// Driver-driven delivery status transitions (Phase 8): en_route_to_pickup ->
// picked_up -> en_route_to_customer -> delivered. Drivers have NO
// client-facing UPDATE grant on vendor_suborders (see migration 0010) --
// this function verifies claim ownership under the caller's own JWT, then
// switches to the service-role client for the actual writes. The DB trigger
// (migration 0037's extended guard_suborder_status_transition) is still the
// real enforcement of legal single-step transitions; the NEXT map below is
// defense-in-depth for a clean error message.
//
// On 'delivered': fires the driver's Stripe Transfer (mirrors the cook-side
// Transfer in stripe-webhook exactly -- same idempotencyKey convention, same
// graceful degradation via audit_log on failure, never blocks completion),
// then a SEPARATE update to 'completed' -- the guard trigger only allows one
// status-step per statement, so en_route_to_customer -> completed in one
// call would be silently rejected.
//
// Bundled delivery (§40): each kitchen is picked up on its own
// ({ suborderId, newStatus: "en_route_to_pickup" | "picked_up" }), then the
// whole bundle heads out and is delivered at once
// ({ bundleId, newStatus: "en_route_to_customer" | "delivered" }), once every
// kitchen still in the run is picked up. "delivered" pays ONE Transfer for the
// whole bundle (delivery_bundle_claims.driver_payout_cents).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";
import { corsHeaders } from "../_shared/cors.ts";
import { loadSettings, sendPush } from "../_shared/push.ts";

const NEXT: Record<string, string> = {
  claimed: "en_route_to_pickup",
  en_route_to_pickup: "picked_up",
  picked_up: "en_route_to_customer",
  en_route_to_customer: "delivered",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const { suborderId, bundleId, newStatus } = (await req.json()) as { suborderId?: string; bundleId?: string; newStatus?: string };
    if ((!suborderId && !bundleId) || !newStatus) return json({ error: "suborderId (or bundleId) and newStatus are required" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401);

    if (bundleId) return await updateBundle(service, user.id, bundleId, newStatus, json);
    if (!suborderId) return json({ error: "suborderId is required" }, 400);

    // Ownership check: reads under the caller's OWN JWT. vendor_suborders_select
    // (is_active_driver_for_suborder) and delivery_claims_select
    // (owns_vendor(driver_vendor_id)) both only succeed if this user is
    // really the claiming driver.
    const { data: so } = await supabase
      .from("vendor_suborders")
      .select("id, status, order_id, vendor_id")
      .eq("id", suborderId)
      .maybeSingle();
    if (!so) return json({ error: "Order not found or you don't have an active claim on it" }, 404);

    // Service role: app users can't read stripe_account_id (0069). Limited to
    // the caller's own vendor by owner_profile_id -- keep that filter.
    const { data: driverVendor } = await service
      .from("vendors")
      .select("id, stripe_account_id")
      .eq("owner_profile_id", user.id)
      .maybeSingle();
    const { data: claim } = await supabase
      .from("delivery_claims")
      .select("*")
      .eq("vendor_suborder_id", suborderId)
      .is("released_at", null)
      .maybeSingle();
    if (!claim || !driverVendor || claim.driver_vendor_id !== driverVendor.id) {
      return json({ error: "You don't have an active claim on this order" }, 403);
    }

    if (NEXT[so.status] !== newStatus) {
      return json({ error: `Cannot move from ${so.status} to ${newStatus}` }, 400);
    }
    // A bundle leaves the last kitchen and is delivered as a whole.
    if (claim.delivery_bundle_claim_id && (newStatus === "en_route_to_customer" || newStatus === "delivered")) {
      return json({ error: "This order is part of a bundle; update the bundle once every kitchen is picked up.", code: "bundle" }, 400);
    }

    if (newStatus !== "delivered") {
      const timestampColumn = `${newStatus}_at`;
      const { error: updateErr } = await service.from("vendor_suborders").update({ status: newStatus }).eq("id", suborderId);
      if (updateErr) return json({ error: updateErr.message }, 400);
      await service.from("delivery_claims").update({ [timestampColumn]: new Date().toISOString() }).eq("id", claim.id);

      await service.from("audit_log").insert({
        actor_profile_id: user.id,
        action: "delivery_status_changed",
        target_table: "vendor_suborders",
        target_id: suborderId,
        metadata: { from: so.status, to: newStatus, claim_id: claim.id },
      });
      if (newStatus === "en_route_to_customer") await pushDeliveryUpdate(service, [suborderId!], newStatus);

      return json({ ok: true });
    }

    // 'delivered': first update, en_route_to_customer -> delivered.
    const { error: deliveredErr } = await service.from("vendor_suborders").update({ status: "delivered" }).eq("id", suborderId);
    if (deliveredErr) return json({ error: deliveredErr.message }, 400);
    await service.from("delivery_claims").update({ delivered_at: new Date().toISOString() }).eq("id", claim.id);

    await service.from("audit_log").insert({
      actor_profile_id: user.id,
      action: "delivery_status_changed",
      target_table: "vendor_suborders",
      target_id: suborderId,
      metadata: { from: so.status, to: "delivered", claim_id: claim.id },
    });
    await pushDeliveryUpdate(service, [suborderId!], "delivered");

    // Best-effort driver payout Transfer -- graceful degradation, same
    // pattern as the cook-side Transfer in stripe-webhook. Never blocks
    // marking the delivery complete.
    if (!driverVendor.stripe_account_id) {
      await service.from("audit_log").insert({
        action: "delivery_transfer_skipped_no_stripe_account",
        target_table: "delivery_claims",
        target_id: claim.id,
        metadata: { vendor_suborder_id: suborderId },
      });
    } else {
      try {
        const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2025-08-27.basil" });
        // source_transaction ties the payout to the charge that funded it.
        // Direct charges (§39): that's the platform delivery-fee charge (the
        // food charge lives on the cook's account). Old orders: the single
        // platform charge on the order.
        const { data: payment } = await service
          .from("vendor_suborders")
          .select("charge_model, delivery_payment_intent_id")
          .eq("id", suborderId)
          .single();
        let fundingPaymentIntent: string | null = null;
        if (payment?.charge_model === "direct") {
          fundingPaymentIntent = payment.delivery_payment_intent_id;
        } else {
          const { data: order } = await service.from("orders").select("payment_intent_id").eq("id", so.order_id).single();
          fundingPaymentIntent = order?.payment_intent_id ?? null;
        }
        let sourceCharge: string | undefined;
        if (fundingPaymentIntent) {
          const pi = await stripe.paymentIntents.retrieve(fundingPaymentIntent);
          sourceCharge = typeof pi.latest_charge === "string" ? pi.latest_charge : undefined;
        }
        const transfer = await stripe.transfers.create(
          {
            amount: claim.driver_payout_cents,
            currency: "usd",
            destination: driverVendor.stripe_account_id,
            transfer_group: so.order_id,
            source_transaction: sourceCharge,
          },
          { idempotencyKey: `driver-transfer-${claim.id}` }
        );
        await service.from("delivery_claims").update({ stripe_transfer_id: transfer.id }).eq("id", claim.id);
      } catch (transferErr) {
        await service.from("audit_log").insert({
          action: "delivery_transfer_failed",
          target_table: "delivery_claims",
          target_id: claim.id,
          reason: (transferErr as Error).message,
          metadata: { vendor_suborder_id: suborderId },
        });
      }
    }

    // Second, separate update: delivered -> completed. Spec's UI has no
    // separate "mark completed" tap for delivery orders once delivered --
    // completion is automatic.
    const { error: completedErr } = await service.from("vendor_suborders").update({ status: "completed" }).eq("id", suborderId);
    if (completedErr) {
      await service.from("audit_log").insert({
        action: "delivery_completion_update_failed",
        target_table: "vendor_suborders",
        target_id: suborderId,
        reason: completedErr.message,
      });
    }

    return json({ ok: true });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

type Json = (body: unknown, status?: number) => Response;
type Service = SupabaseClient;

const GONE = new Set(["cancelled", "refunded"]);

/** "On the way" / "Delivered" pushes for customers who chose push (§63
 * group 6). New: no text or email existed for these steps, so none is
 * added. One push per customer, even for a bundle. Best-effort. */
async function pushDeliveryUpdate(service: Service, suborderIds: string[], status: string): Promise<void> {
  try {
    const { data } = await service
      .from("vendor_suborders")
      .select("id, orders(customer_profile_id)")
      .in("id", suborderIds);
    const byCustomer = new Map<string, string>();
    for (const row of data ?? []) {
      const customer = (row.orders as unknown as { customer_profile_id: string } | null)?.customer_profile_id;
      if (customer && !byCustomer.has(customer)) byCustomer.set(customer, row.id);
    }
    const settings = await loadSettings(service, Array.from(byCustomer.keys()));
    for (const [customer, suborderId] of byCustomer) {
      if (settings.get(customer)?.order_updates !== "push") continue;
      await sendPush(service, [customer], {
        title: status === "delivered" ? "Your order was delivered" : "Your order is on the way",
        body: status === "delivered" ? "Enjoy! You can rate your order in the app." : "Your driver has picked up your food and is heading to you.",
        url: `/order-tracking/${suborderId}`,
      });
    }
  } catch (err) {
    await service.from("audit_log").insert({ action: "push_send_failed", reason: (err as Error).message, metadata: { status } });
  }
}

async function updateBundle(service: Service, userId: string, bundleId: string, newStatus: string, json: Json): Promise<Response> {
  if (newStatus !== "en_route_to_customer" && newStatus !== "delivered") {
    return json({ error: "A bundle can only be marked out for delivery or delivered; pick up each kitchen on its own." }, 400);
  }
  // Service role, limited to the caller's own vendor by owner_profile_id.
  const { data: driverVendor } = await service.from("vendors").select("id, stripe_account_id").eq("owner_profile_id", userId).maybeSingle();
  const { data: claim } = await service
    .from("delivery_bundle_claims")
    .select("*")
    .eq("delivery_bundle_id", bundleId)
    .is("released_at", null)
    .maybeSingle();
  if (!claim || !driverVendor || claim.driver_vendor_id !== driverVendor.id) {
    return json({ error: "You don't have an active claim on this bundle" }, 403);
  }
  const { data: bundle } = await service.from("delivery_bundles").select("id, status, delivery_payment_intent_id").eq("id", bundleId).single();
  const { data: allStops } = await service
    .from("vendor_suborders")
    .select("id, order_id, status")
    .eq("delivery_bundle_id", bundleId)
    .order("bundle_stop_index");
  const stops = (allStops ?? []).filter((s) => !GONE.has(s.status));
  if (!bundle || bundle.status !== "active" || stops.length === 0) return json({ error: "This bundle is no longer active" }, 409);

  const from = newStatus === "en_route_to_customer" ? "picked_up" : "en_route_to_customer";
  const notReady = stops.filter((s) => s.status !== from);
  if (notReady.length > 0) {
    return json(
      { error: newStatus === "en_route_to_customer" ? "Pick up every kitchen in the bundle first." : "Head out for delivery first.", code: "stops_not_ready" },
      409
    );
  }
  const now = new Date().toISOString();
  const { data: childClaims } = await service
    .from("delivery_claims")
    .select("id, vendor_suborder_id")
    .eq("delivery_bundle_claim_id", claim.id)
    .is("released_at", null);

  for (const stop of stops) {
    const { error } = await service.from("vendor_suborders").update({ status: newStatus }).eq("id", stop.id).eq("status", from);
    if (error) return json({ error: error.message }, 400);
  }
  const childIds = (childClaims ?? []).filter((c) => stops.some((s) => s.id === c.vendor_suborder_id)).map((c) => c.id);
  if (childIds.length > 0) await service.from("delivery_claims").update({ [`${newStatus}_at`]: now }).in("id", childIds);
  await service.from("audit_log").insert({
    actor_profile_id: userId,
    action: "delivery_bundle_status_changed",
    target_table: "delivery_bundles",
    target_id: bundleId,
    metadata: { from, to: newStatus, bundle_claim_id: claim.id, stops: stops.map((s) => s.id) },
  });
  await pushDeliveryUpdate(service, stops.map((s) => s.id), newStatus);
  if (newStatus === "en_route_to_customer") return json({ ok: true });

  // Delivered: one payout for the whole bundle, funded by the bundle's
  // delivery charge. Best-effort, never blocks completion.
  await service.from("delivery_bundle_claims").update({ delivered_at: now }).eq("id", claim.id);
  await service.from("delivery_bundles").update({ status: "delivered", delivered_at: now }).eq("id", bundleId).eq("status", "active");
  if (!driverVendor.stripe_account_id) {
    await service.from("audit_log").insert({
      action: "delivery_transfer_skipped_no_stripe_account",
      target_table: "delivery_bundle_claims",
      target_id: claim.id,
      metadata: { delivery_bundle_id: bundleId },
    });
  } else if (claim.driver_payout_cents > 0 && !claim.stripe_transfer_id) {
    try {
      const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2025-08-27.basil" });
      let sourceCharge: string | undefined;
      if (bundle.delivery_payment_intent_id) {
        const pi = await stripe.paymentIntents.retrieve(bundle.delivery_payment_intent_id);
        sourceCharge = typeof pi.latest_charge === "string" ? pi.latest_charge : undefined;
      }
      const transfer = await stripe.transfers.create(
        {
          amount: claim.driver_payout_cents,
          currency: "usd",
          destination: driverVendor.stripe_account_id,
          transfer_group: `bundle-${bundleId}`,
          source_transaction: sourceCharge,
        },
        { idempotencyKey: `driver-transfer-bundle-${claim.id}` }
      );
      await service.from("delivery_bundle_claims").update({ stripe_transfer_id: transfer.id }).eq("id", claim.id);
    } catch (transferErr) {
      await service.from("audit_log").insert({
        action: "delivery_transfer_failed",
        target_table: "delivery_bundle_claims",
        target_id: claim.id,
        reason: (transferErr as Error).message,
        metadata: { delivery_bundle_id: bundleId },
      });
    }
  }

  for (const stop of stops) {
    const { error } = await service.from("vendor_suborders").update({ status: "completed" }).eq("id", stop.id).eq("status", "delivered");
    if (error) {
      await service.from("audit_log").insert({
        action: "delivery_completion_update_failed",
        target_table: "vendor_suborders",
        target_id: stop.id,
        reason: error.message,
      });
    }
  }
  return json({ ok: true });
}
