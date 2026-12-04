// Re-prices a paid bundle after a kitchen leaves it (HANDOFF.md §40, step 5):
// a cook cancels, admin refunds that kitchen, or (no driver) the customer
// takes that kitchen as pickup or a refund, or T3 refunds it.
//
//   - New fee = the bundle formula over the kitchens still in the run
//     (farthest remaining first), never more than the current fee. One
//     kitchen left = a normal single delivery's price.
//   - The customer gets back (charged - already refunded - new fee) from the
//     bundle's delivery PaymentIntent.
//   - An unpaid driver claim's payout is re-split from the new fee at the
//     claim's locked split %. (The driver is paid at "delivered", so before
//     that it is always unpaid.)
//   - No kitchen left: the whole remaining delivery fee is refunded, the
//     bundle is cancelled and any claim released.
//   - The state retail delivery fee (§54 B step 4) is one per delivery: it
//     stays while any kitchen is left and is refunded with the rest when
//     none is. It is never part of the fee or the driver's split.
//
// Safe to call more than once: a conditional update on (fee, refunded) makes
// one caller the winner, and the refund's idempotency key is tied to it.
// A delivered or unpaid bundle is left alone (after delivery the driver's pay
// and the delivery fee don't change, §40).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type Stripe from "npm:stripe@17";
import { calculateBundleDeliveryFee, directMiles, routeMiles } from "./bundle-pricing.ts";

export type RepriceResult =
  | { status: "repriced"; deliveryFeeCents: number; refundedCents: number; refundError?: string }
  | { status: "skipped"; reason: string };

const GONE = new Set(["cancelled", "refunded"]);

export async function repriceDeliveryBundle(
  service: SupabaseClient,
  stripe: Stripe,
  bundleId: string,
  reason: string
): Promise<RepriceResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: bundle, error } = await service.from("delivery_bundles").select("*").eq("id", bundleId).maybeSingle();
    if (error) throw error;
    if (!bundle) return { status: "skipped", reason: "bundle not found" };
    if (bundle.status !== "active") return { status: "skipped", reason: `bundle is ${bundle.status}` };

    const { data: stops, error: stopError } = await service
      .from("vendor_suborders")
      .select("id, vendor_id, status, bundle_stop_index")
      .eq("delivery_bundle_id", bundleId)
      .order("bundle_stop_index");
    if (stopError) throw stopError;
    const remaining = (stops ?? []).filter((s) => !GONE.has(s.status));

    let pricing: Record<string, unknown> = {};
    let newFee = 0;
    if (remaining.length > 0) {
      const mapboxToken = Deno.env.get("MAPBOX_TOKEN");
      if (!mapboxToken) throw new Error("MAPBOX_TOKEN not set");
      const { data: kitchens } = await service.from("vendors").select("id, lat, lng").in("id", remaining.map((s) => s.vendor_id));
      const byId = new Map((kitchens ?? []).map((k) => [k.id, k]));
      const points = remaining.map((s) => ({ lat: byId.get(s.vendor_id)!.lat, lng: byId.get(s.vendor_id)!.lng }));
      const customer = { lat: bundle.delivery_lat, lng: bundle.delivery_lng };
      const firstDirect = await directMiles(points[0], customer, mapboxToken);
      const route = remaining.length === 1 ? firstDirect : await routeMiles(points, customer, mapboxToken);
      const breakdown = calculateBundleDeliveryFee(bundle, { routeMiles: route, firstStopDirectMiles: firstDirect, stopCount: remaining.length });
      newFee = Math.min(breakdown.deliveryFeeCents, bundle.delivery_fee_cents);
      pricing = {
        route_miles: route,
        first_stop_direct_miles: firstDirect,
        distance_fee_cents: breakdown.distanceFeeCents,
        stop_fees_cents: breakdown.stopFeesCents,
      };
    } else {
      pricing = { distance_fee_cents: 0, stop_fees_cents: 0 };
    }

    const charged = bundle.charged_delivery_fee_cents ?? 0;
    const feeRefundDue = Math.max(0, charged - bundle.refunded_delivery_fee_cents - newFee);
    const rdfRefundDue =
      remaining.length === 0 && bundle.retail_delivery_fee_collected_at
        ? Math.max(0, (bundle.retail_delivery_fee_cents ?? 0) - (bundle.retail_delivery_fee_refunded_cents ?? 0))
        : 0;
    const refundDue = feeRefundDue + rdfRefundDue;
    if (newFee === bundle.delivery_fee_cents && refundDue === 0 && remaining.length > 0) {
      return { status: "skipped", reason: "price unchanged" };
    }

    const now = new Date().toISOString();
    const { data: won } = await service
      .from("delivery_bundles")
      .update({
        ...pricing,
        delivery_fee_cents: newFee,
        refunded_delivery_fee_cents: bundle.refunded_delivery_fee_cents + feeRefundDue,
        ...(rdfRefundDue > 0 ? { retail_delivery_fee_refunded_cents: (bundle.retail_delivery_fee_refunded_cents ?? 0) + rdfRefundDue } : {}),
        ...(remaining.length === 0 ? { status: "cancelled", cancelled_at: now } : {}),
      })
      .eq("id", bundleId)
      .eq("status", "active")
      .eq("delivery_fee_cents", bundle.delivery_fee_cents)
      .eq("refunded_delivery_fee_cents", bundle.refunded_delivery_fee_cents)
      .select("id");
    if (!won || won.length === 0) continue; // someone else re-priced first; look again

    let refundError: string | undefined;
    if (refundDue > 0) {
      if (!bundle.delivery_payment_intent_id) {
        refundError = "Bundle has no delivery payment";
      } else {
        try {
          await stripe.refunds.create(
            { payment_intent: bundle.delivery_payment_intent_id, amount: refundDue },
            { idempotencyKey: `bundle-reprice-${bundleId}-${bundle.refunded_delivery_fee_cents}-${refundDue}` }
          );
        } catch (err) {
          refundError = (err as Error).message;
        }
      }
      if (refundError) {
        // The bundle already records the lower fee; the money needs a manual refund.
        await service.from("audit_log").insert({
          action: "bundle_reprice_refund_failed",
          target_table: "delivery_bundles",
          target_id: bundleId,
          reason: refundError,
          metadata: { amount_cents: refundDue, delivery_payment_intent_id: bundle.delivery_payment_intent_id },
        });
      }
      // The delivery fee isn't on any one kitchen's order, so order statuses
      // don't change here; the bundle records charged / refunded.
    }

    // Unpaid driver claim: re-split, or release when nothing is left.
    const { data: claim } = await service
      .from("delivery_bundle_claims")
      .select("id, delivery_payout_split_pct, stripe_transfer_id")
      .eq("delivery_bundle_id", bundleId)
      .is("released_at", null)
      .maybeSingle();
    if (claim && !claim.stripe_transfer_id) {
      if (remaining.length === 0) {
        await service.from("delivery_bundle_claims").update({ released_at: now, release_reason: "bundle_cancelled" }).eq("id", claim.id);
        await service.from("delivery_claims").update({ released_at: now, release_reason: "bundle_cancelled" }).eq("delivery_bundle_claim_id", claim.id).is("released_at", null);
      } else {
        const payout = Math.round(newFee * (Number(claim.delivery_payout_split_pct) / 100));
        await service.from("delivery_bundle_claims").update({ driver_payout_cents: payout, cotto_delivery_fee_cents: newFee - payout }).eq("id", claim.id);
      }
    }

    await service.from("audit_log").insert({
      action: "bundle_repriced",
      target_table: "delivery_bundles",
      target_id: bundleId,
      reason,
      metadata: {
        old_fee_cents: bundle.delivery_fee_cents,
        new_fee_cents: newFee,
        refunded_cents: refundDue,
        refunded_retail_delivery_fee_cents: rdfRefundDue,
        stops_left: remaining.length,
        refund_error: refundError,
        ...pricing,
      },
    });
    return { status: "repriced", deliveryFeeCents: newFee, refundedCents: refundDue, refundError };
  }
  return { status: "skipped", reason: "kept losing the re-price race" };
}
