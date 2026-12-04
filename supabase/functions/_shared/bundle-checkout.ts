// Bundled delivery checkout settlement (HANDOFF.md §40 step 4).
//
// A bundle has one order + one suborder per kitchen, each with its own food
// PaymentIntent on that cook's account, and ONE manual-capture delivery
// PaymentIntent on the platform for the whole bundle fee
// (delivery_bundles.delivery_payment_intent_id).
//
// settleDeliveryBundle moves a bundle forward as far as Stripe's state allows
// and is safe to call any number of times, from any caller (checkout-complete,
// the webhooks, cron-direct-checkout-cleanup):
//   - delivery authorized -> clone the saved card to each cook's account and
//     charge each kitchen's food (only when allowCharge)
//   - a kitchen's food charge fails -> that stop is dropped (order cancelled)
//   - every stop decided -> re-price the route without the dropped stops,
//     capture that (never more than authorized), mark the paid orders paid
//   - no stop succeeded -> cancel the delivery authorization
// With `abandon` (the cleanup cron), a stop still waiting on 3DS is treated as
// failed. The customer is never charged for delivery without food.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type Stripe from "npm:stripe@17";
import { calculateBundleDeliveryFee, directMiles, routeMiles } from "./bundle-pricing.ts";
import { finalizeDirectOrder, type DirectSuborder, SUBORDER_COLUMNS } from "./direct-checkout.ts";

export type BundleSettleResult =
  | { status: "paid"; droppedKitchens: { vendorId: string; message: string }[] }
  | { status: "cancelled"; message?: string }
  | { status: "awaiting_payment" }
  | { status: "processing" }
  | { status: "requires_action"; clientSecret: string; stripeAccountId: string; orderId: string }
  | { status: "failed"; message: string };

interface BundleRow {
  id: string;
  status: string;
  cart_id: string | null;
  customer_profile_id: string;
  delivery_payment_intent_id: string | null;
  delivery_fee_cents: number;
  // State retail delivery fee (§54 B step 4), captured with the delivery fee
  // but kept out of it (and out of charged_delivery_fee_cents).
  retail_delivery_fee_cents: number;
  delivery_lat: number;
  delivery_lng: number;
  base_delivery_fee_cents: number;
  per_mile_fee_cents: number;
  free_delivery_miles: number;
  stop_fee_cents: number;
}

type Stop = DirectSuborder & { bundle_stop_index: number };
type StopOrder = { id: string; status: string; cart_id: string | null; customer_profile_id: string; total_cents: number };
type LoadedStop = Stop & { orders: StopOrder };
type Outcome = { kind: "succeeded"; pi: Stripe.PaymentIntent } | { kind: "failed"; message: string } | { kind: "requires_action"; pi: Stripe.PaymentIntent } | { kind: "processing" } | { kind: "waiting" };

async function audit(service: SupabaseClient, action: string, bundleId: string, reason: string, metadata: Record<string, unknown> = {}) {
  await service.from("audit_log").insert({ action, target_table: "delivery_bundles", target_id: bundleId, reason, metadata });
}

async function loadBundle(service: SupabaseClient, bundleId: string) {
  const { data: bundle, error } = await service.from("delivery_bundles").select("*").eq("id", bundleId).maybeSingle();
  if (error) throw error;
  if (!bundle) return null;
  const { data: stops, error: stopError } = await service
    .from("vendor_suborders")
    .select(`${SUBORDER_COLUMNS}, bundle_stop_index, orders!inner(id, status, cart_id, customer_profile_id, total_cents, created_at)`)
    .eq("delivery_bundle_id", bundleId)
    .order("bundle_stop_index");
  if (stopError) throw stopError;
  return { bundle: bundle as BundleRow, stops: (stops ?? []) as unknown as LoadedStop[] };
}

async function cancelFoodPi(service: SupabaseClient, stripe: Stripe, stop: Stop, bundleId: string) {
  if (!stop.stripe_payment_intent_id) return;
  try {
    const food = await stripe.paymentIntents.retrieve(stop.stripe_payment_intent_id, {}, { stripeAccount: stop.stripe_account_id! });
    if (food.status === "succeeded") throw new Error("Food charge succeeded; settle instead of cancel");
    if (food.status !== "canceled") await stripe.paymentIntents.cancel(food.id, {}, { stripeAccount: stop.stripe_account_id! });
  } catch (err) {
    if ((err as Error).message.startsWith("Food charge succeeded")) throw err;
    await audit(service, "bundle_food_cancel_failed", bundleId, (err as Error).message, { vendor_suborder_id: stop.id });
  }
}

async function dropStop(service: SupabaseClient, stripe: Stripe, stop: Stop, bundleId: string, reason: string) {
  await cancelFoodPi(service, stripe, stop, bundleId);
  const { data: cancelled } = await service
    .from("orders")
    .update({ status: "cancelled" })
    .eq("id", stop.order_id)
    .eq("status", "pending_payment")
    .select("id");
  if (cancelled && cancelled.length > 0) {
    await service.from("vendor_suborders").update({ status: "cancelled" }).eq("id", stop.id);
    await audit(service, "bundle_stop_dropped", bundleId, reason, { vendor_suborder_id: stop.id, order_id: stop.order_id });
  }
}

/** Cancels a pending bundle: every unpaid stop and the delivery authorization. A paid bundle is left alone. */
export async function cancelDeliveryBundle(service: SupabaseClient, stripe: Stripe, bundleId: string, reason: string): Promise<void> {
  const loaded = await loadBundle(service, bundleId);
  if (!loaded || loaded.bundle.status !== "pending_payment") return;
  const { bundle, stops } = loaded;

  // Never cancel food that was actually charged: settle instead.
  for (const stop of stops) {
    if (stop.orders.status === "pending_payment") await cancelFoodPi(service, stripe, stop, bundleId);
  }
  if (bundle.delivery_payment_intent_id) {
    try {
      const delivery = await stripe.paymentIntents.retrieve(bundle.delivery_payment_intent_id);
      if (delivery.status !== "canceled" && delivery.status !== "succeeded") await stripe.paymentIntents.cancel(delivery.id);
    } catch (err) {
      await audit(service, "bundle_delivery_cancel_failed", bundleId, (err as Error).message);
    }
  }
  const { data: won } = await service
    .from("delivery_bundles")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", bundleId)
    .eq("status", "pending_payment")
    .select("id");
  if (won && won.length > 0) {
    for (const stop of stops) {
      const { data: c } = await service
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", stop.order_id)
        .eq("status", "pending_payment")
        .select("id");
      if (c && c.length > 0) await service.from("vendor_suborders").update({ status: "cancelled" }).eq("id", stop.id);
    }
    await audit(service, "bundle_checkout_cancelled", bundleId, reason);
  }
}

async function chargeFood(service: SupabaseClient, stripe: Stripe, stop: Stop, deliveryPi: Stripe.PaymentIntent): Promise<Outcome> {
  const paymentMethodId = typeof deliveryPi.payment_method === "string" ? deliveryPi.payment_method : deliveryPi.payment_method?.id;
  const customerId = typeof deliveryPi.customer === "string" ? deliveryPi.customer : deliveryPi.customer?.id;
  if (!paymentMethodId || !customerId) throw new Error(`Bundle delivery PaymentIntent ${deliveryPi.id} has no saved card`);
  const stripeAccount = stop.stripe_account_id!;
  const cloned = await stripe.paymentMethods.create(
    { customer: customerId, payment_method: paymentMethodId },
    { stripeAccount, idempotencyKey: `clone-pm-${stop.id}` }
  );
  try {
    const pi = await stripe.paymentIntents.create(
      {
        amount: stop.subtotal_cents + stop.tax_cents,
        currency: "usd",
        payment_method: cloned.id,
        payment_method_types: ["card"],
        confirm: true,
        use_stripe_sdk: true,
        application_fee_amount: stop.platform_fee_cents,
        metadata: { order_id: stop.order_id, vendor_suborder_id: stop.id, charge_model: "direct", kind: "food" },
        description: `Cotto order ${stop.order_id}`,
      },
      { stripeAccount, idempotencyKey: `food-pi-${stop.id}` }
    );
    await service.from("vendor_suborders").update({ stripe_payment_intent_id: pi.id }).eq("id", stop.id);
    stop.stripe_payment_intent_id = pi.id;
    return classify(pi, true);
  } catch (err) {
    const stripeErr = err as Stripe.errors.StripeError;
    const failedPi = (stripeErr.raw as { payment_intent?: Stripe.PaymentIntent } | undefined)?.payment_intent;
    if (failedPi?.id) {
      await service.from("vendor_suborders").update({ stripe_payment_intent_id: failedPi.id }).eq("id", stop.id);
      stop.stripe_payment_intent_id = failedPi.id;
    }
    if (stripeErr.type === "StripeCardError" || failedPi) {
      return { kind: "failed", message: stripeErr.message ?? "Your card was declined." };
    }
    throw err;
  }
}

function classify(pi: Stripe.PaymentIntent, serverConfirmed: boolean): Outcome {
  switch (pi.status) {
    case "succeeded":
      return { kind: "succeeded", pi };
    case "requires_action":
      return { kind: "requires_action", pi };
    case "processing":
      return { kind: "processing" };
    case "canceled":
      return { kind: "failed", message: "Payment was canceled." };
    default:
      return serverConfirmed
        ? { kind: "failed", message: pi.last_payment_error?.message ?? "Your card couldn't be charged." }
        : { kind: "waiting" };
  }
}

export async function settleDeliveryBundle(
  service: SupabaseClient,
  stripe: Stripe,
  bundleId: string,
  opts: { allowCharge: boolean; abandon?: boolean }
): Promise<BundleSettleResult> {
  const loaded = await loadBundle(service, bundleId);
  if (!loaded) throw new Error(`Bundle ${bundleId} not found`);
  const { bundle, stops } = loaded;
  if (bundle.status === "active" || bundle.status === "delivered") return { status: "paid", droppedKitchens: [] };
  if (bundle.status !== "pending_payment") return { status: "cancelled" };

  if (!bundle.delivery_payment_intent_id) {
    if (opts.abandon) await cancelDeliveryBundle(service, stripe, bundleId, "abandoned before payment was set up");
    return opts.abandon ? { status: "cancelled" } : { status: "awaiting_payment" };
  }
  const deliveryPi = await stripe.paymentIntents.retrieve(bundle.delivery_payment_intent_id);
  if (deliveryPi.status === "canceled") {
    await cancelDeliveryBundle(service, stripe, bundleId, "delivery authorization canceled");
    return { status: "cancelled" };
  }
  if (deliveryPi.status !== "requires_capture" && deliveryPi.status !== "succeeded") {
    if (opts.abandon) {
      await cancelDeliveryBundle(service, stripe, bundleId, `abandoned checkout (${deliveryPi.status})`);
      return { status: "cancelled" };
    }
    return deliveryPi.status === "processing" ? { status: "processing" } : { status: "awaiting_payment" };
  }

  // 1. Each kitchen's food charge.
  const outcomes = new Map<string, Outcome>();
  for (const stop of stops) {
    if (stop.orders.status === "paid") {
      outcomes.set(stop.id, { kind: "succeeded", pi: null as unknown as Stripe.PaymentIntent });
      continue;
    }
    if (stop.orders.status !== "pending_payment") {
      outcomes.set(stop.id, { kind: "failed", message: "Order was cancelled." });
      continue;
    }
    if (stop.stripe_payment_intent_id) {
      const pi = await stripe.paymentIntents.retrieve(stop.stripe_payment_intent_id, {}, { stripeAccount: stop.stripe_account_id! });
      outcomes.set(stop.id, classify(pi, true));
    } else if (opts.allowCharge) {
      outcomes.set(stop.id, await chargeFood(service, stripe, stop, deliveryPi));
    } else {
      outcomes.set(stop.id, { kind: "waiting" });
    }
  }

  // 2. Anything still undecided?
  if (!opts.abandon) {
    for (const stop of stops) {
      const o = outcomes.get(stop.id)!;
      if (o.kind === "requires_action") {
        return { status: "requires_action", clientSecret: o.pi.client_secret!, stripeAccountId: stop.stripe_account_id!, orderId: stop.order_id };
      }
    }
    for (const o of outcomes.values()) {
      if (o.kind === "processing") return { status: "processing" };
      if (o.kind === "waiting") return { status: "awaiting_payment" };
    }
  }

  // 3. Every stop is decided (or abandoned): drop the failures.
  const dropped: { vendorId: string; message: string }[] = [];
  const kept: LoadedStop[] = [];
  for (const stop of stops) {
    const o = outcomes.get(stop.id)!;
    if (o.kind === "succeeded") {
      kept.push(stop);
      continue;
    }
    const message = o.kind === "failed" ? o.message : "Payment wasn't finished in time.";
    try {
      await dropStop(service, stripe, stop, bundleId, `food charge failed: ${message}`);
    } catch {
      // Its food charge succeeded after all (a race with 3DS): keep it.
      kept.push(stop);
      continue;
    }
    if (stop.orders.status === "pending_payment") dropped.push({ vendorId: stop.vendor_id, message });
  }

  if (kept.length === 0) {
    await cancelDeliveryBundle(service, stripe, bundleId, "no kitchen's food was charged");
    return { status: "failed", message: dropped[0]?.message ?? "Your card couldn't be charged." };
  }

  // 4. Re-price without the dropped stops (never more than authorized), capture.
  let fee = bundle.delivery_fee_cents;
  let pricing: Record<string, unknown> = {};
  if (kept.length < stops.length) {
    const mapboxToken = Deno.env.get("MAPBOX_TOKEN");
    if (!mapboxToken) throw new Error("MAPBOX_TOKEN not set");
    const { data: kitchens } = await service.from("vendors").select("id, lat, lng").in("id", kept.map((s) => s.vendor_id));
    const byId = new Map((kitchens ?? []).map((k) => [k.id, k]));
    const ordered = [...kept].sort((a, b) => a.bundle_stop_index - b.bundle_stop_index);
    const points = ordered.map((s) => ({ lat: byId.get(s.vendor_id)!.lat, lng: byId.get(s.vendor_id)!.lng }));
    const customer = { lat: bundle.delivery_lat, lng: bundle.delivery_lng };
    const firstDirect = await directMiles(points[0], customer, mapboxToken);
    const route = ordered.length === 1 ? firstDirect : await routeMiles(points, customer, mapboxToken);
    const breakdown = calculateBundleDeliveryFee(bundle, { routeMiles: route, firstStopDirectMiles: firstDirect, stopCount: ordered.length });
    fee = Math.min(breakdown.deliveryFeeCents, bundle.delivery_fee_cents);
    pricing = {
      route_miles: route,
      first_stop_direct_miles: firstDirect,
      distance_fee_cents: breakdown.distanceFeeCents,
      stop_fees_cents: breakdown.stopFeesCents,
      delivery_fee_cents: fee,
    };
  }

  const rdfCents = bundle.retail_delivery_fee_cents ?? 0;
  let deliveryCaptured = deliveryPi.status === "succeeded";
  if (deliveryPi.status === "requires_capture") {
    try {
      await stripe.paymentIntents.capture(
        deliveryPi.id,
        { amount_to_capture: fee + rdfCents },
        { idempotencyKey: `capture-bundle-${bundleId}-${fee}-${rdfCents}` }
      );
      deliveryCaptured = true;
    } catch (err) {
      // Food is already charged, so the bundle goes ahead; flag the
      // uncollected delivery fee for manual follow-up.
      await audit(service, "bundle_delivery_capture_failed", bundleId, (err as Error).message, { delivery_payment_intent_id: deliveryPi.id, amount: fee });
    }
  } else {
    fee = deliveryPi.amount_received != null ? Math.max(0, deliveryPi.amount_received - rdfCents) : fee;
  }

  // 5. Activate the bundle (one winner), then finalize each paid kitchen.
  const { data: won } = await service
    .from("delivery_bundles")
    .update({
      ...pricing,
      status: "active",
      charged_delivery_fee_cents: fee,
      ...(deliveryCaptured && rdfCents > 0 ? { retail_delivery_fee_collected_at: new Date().toISOString() } : {}),
    })
    .eq("id", bundleId)
    .eq("status", "pending_payment")
    .select("id");
  if (won && won.length > 0 && dropped.length > 0) {
    await audit(service, "bundle_repriced_at_checkout", bundleId, "kitchen(s) dropped at checkout", { dropped, ...pricing });
  }

  for (const stop of kept) {
    if (stop.orders.status !== "pending_payment") continue;
    const outcome = outcomes.get(stop.id);
    const foodPi = outcome?.kind === "succeeded" && outcome.pi
      ? outcome.pi
      : await stripe.paymentIntents.retrieve(stop.stripe_payment_intent_id!, {}, { stripeAccount: stop.stripe_account_id! });
    await finalizeDirectOrder(service, stripe, { ...stop.orders, cart_id: bundle.cart_id }, stop, foodPi);
  }

  return { status: "paid", droppedKitchens: dropped };
}
