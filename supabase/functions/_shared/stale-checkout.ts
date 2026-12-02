// Idempotency for checkout: a cart has at most one in-flight checkout, either
// one pending order (0027) or one pending bundle (0073). A double-tap, a retry,
// or starting another checkout cancels the stale one first. Reusing it blindly
// would risk charging an amount that no longer matches the cart.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type Stripe from "npm:stripe@17";
import { cancelDirectOrder, settleDirectOrder } from "./direct-checkout.ts";
import { cancelDeliveryBundle, settleDeliveryBundle } from "./bundle-checkout.ts";

/** Returns an error to send back, or null when the cart is clear to check out. */
export async function clearStaleCheckouts(
  service: SupabaseClient,
  stripe: Stripe,
  cartId: string
): Promise<{ error: string; status: number } | null> {
  const wentThrough = { error: "Your previous order just went through. Check your orders before paying again.", status: 409 };
  const inProgress = { error: "A checkout is already in progress for this cart. Please try again in a moment.", status: 409 };

  const { data: stalePendingOrder } = await service
    .from("orders")
    .select("id, payment_intent_id, vendor_suborders(charge_model)")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment")
    .maybeSingle();
  if (stalePendingOrder) {
    const staleSuborders = (stalePendingOrder.vendor_suborders ?? []) as { charge_model: string }[];
    if (staleSuborders.some((s) => s.charge_model === "direct")) {
      try {
        await cancelDirectOrder(service, stripe, stalePendingOrder.id, "superseded by a new checkout");
      } catch {
        // Its food charge already succeeded: settle it rather than cancel.
        const settled = await settleDirectOrder(service, stripe, stalePendingOrder.id, { allowCharge: false });
        return settled.status === "paid" ? wentThrough : inProgress;
      }
    } else {
      if (stalePendingOrder.payment_intent_id) {
        try {
          await stripe.paymentIntents.cancel(stalePendingOrder.payment_intent_id);
        } catch {
          // Already canceled/succeeded/failed on Stripe's side -- it's being superseded regardless.
        }
      }
      await service.from("orders").update({ status: "cancelled" }).eq("id", stalePendingOrder.id);
      await service.from("vendor_suborders").update({ status: "cancelled" }).eq("order_id", stalePendingOrder.id);
    }
  }

  const { data: staleBundle } = await service
    .from("delivery_bundles")
    .select("id")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment")
    .maybeSingle();
  if (staleBundle) {
    try {
      await cancelDeliveryBundle(service, stripe, staleBundle.id, "superseded by a new checkout");
    } catch {
      const settled = await settleDeliveryBundle(service, stripe, staleBundle.id, { allowCharge: false });
      return settled.status === "paid" ? wentThrough : inProgress;
    }
  }
  return null;
}
