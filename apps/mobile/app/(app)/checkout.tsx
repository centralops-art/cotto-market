import { formatCents } from "@cotto/shared";
import { useStripe } from "@stripe/stripe-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useAuth } from "../../src/lib/auth-context";
import { useDriverShareNote } from "../../src/lib/driver-share";
import { formatDeliveryMiles, parseBundleBreakdownParam, parseCheckoutBreakdownParam } from "../../src/lib/checkout-breakdown";
import { invokeFunction } from "../../src/lib/invoke-function";
import { useRefreshAllCarts } from "../../src/lib/use-cart";
import { setStripeAccount } from "../../src/lib/stripe-config";
import { formatDayClock } from "../../src/features/cart/time";

type CompleteResult =
  | { status: "paid"; droppedKitchens?: { vendorId: string; message: string }[] }
  | { status: "processing" | "awaiting_payment" | "cancelled"; message?: string }
  | { status: "requires_action"; clientSecret: string; stripeAccountId: string }
  | { status: "failed"; message: string };

function Row({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text className={bold ? "flex-1 font-bold text-white" : "flex-1 text-white/70"}>{label}</Text>
      <Text className={bold ? "font-bold text-white" : "text-white"}>{value}</Text>
    </View>
  );
}

/**
 * Checkout under Stripe Direct charges (HANDOFF.md §39).
 *
 * pickup:   PaymentSheet pays the food directly on the cook's Stripe account.
 * delivery: PaymentSheet authorizes Cotto's delivery fee and saves the card;
 *           checkout-complete then charges the food on the cook's account
 *           with that card (3DS, if asked, runs against the cook's account).
 * bundle:   (§40) like delivery, for several kitchens at once: one delivery
 *           fee on Cotto, then each kitchen's food on that cook's account.
 *           A kitchen whose charge fails is dropped and the delivery fee
 *           re-priced; the confirmation screen says which.
 */
export default function Checkout() {
  const { mode, clientSecret, stripeAccountId, orderId, bundleId, vendorName, breakdown: breakdownParam } = useLocalSearchParams<{
    mode: "pickup" | "delivery" | "bundle";
    clientSecret: string;
    stripeAccountId?: string;
    orderId: string;
    bundleId?: string;
    vendorName?: string;
    breakdown?: string;
  }>();
  const isBundle = mode === "bundle";
  const breakdown = useMemo(() => (isBundle ? null : parseCheckoutBreakdownParam(breakdownParam)), [breakdownParam, isBundle]);
  const bundle = useMemo(() => (isBundle ? parseBundleBreakdownParam(breakdownParam) : null), [breakdownParam, isBundle]);
  const router = useRouter();
  const { profile } = useAuth();
  const { initPaymentSheet, presentPaymentSheet, handleNextAction, retrievePaymentIntent } = useStripe();
  const refreshCarts = useRefreshAllCarts();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Bundle and delivery both pay Cotto first (the delivery fee hold).
  const paysPlatform = mode === "delivery" || isBundle;
  const kitchenName = isBundle
    ? `${bundle?.kitchens.length ?? "Several"} kitchens, one delivery`
    : vendorName || breakdown?.vendors[0]?.vendorName || "the kitchen";
  const totalCents = isBundle ? bundle?.totalCents : breakdown?.totalCents;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Pickup pays on the cook's account; delivery and bundles pay Cotto's.
      await setStripeAccount(paysPlatform ? undefined : stripeAccountId);
      const { error: initError } = await initPaymentSheet({
        merchantDisplayName: paysPlatform ? "Cotto" : kitchenName,
        paymentIntentClientSecret: clientSecret,
        defaultBillingDetails: profile?.full_name ? { name: profile.full_name } : undefined,
        // The sheet's own amount is only the delivery-fee hold, so label the
        // button with the full total the customer will pay.
        primaryButtonLabel: paysPlatform && totalCents != null ? `Pay ${formatCents(totalCents)}` : undefined,
      });
      if (cancelled) return;
      if (initError) setError(initError.message);
      else setReady(true);
    })();
    return () => {
      cancelled = true;
      void setStripeAccount();
    };
  }, [clientSecret, stripeAccountId, paysPlatform, kitchenName, totalCents, initPaymentSheet, profile?.full_name]);

  function confirmationParams(dropped?: { vendorId: string }[]) {
    if (!isBundle) return { orderId };
    const names = (dropped ?? []).map((d) => bundle?.kitchens.find((k) => k.vendorId === d.vendorId)?.vendorName ?? "A kitchen");
    return { bundleId: bundleId ?? "", dropped: names.join("|") };
  }

  // Leaving for the confirmation screen: the server has taken this kitchen's
  // items out of the cart (or will once Stripe catches up).
  function goToConfirmation(params: ReturnType<typeof confirmationParams>) {
    void refreshCarts();
    router.replace({ pathname: "/(app)/order-confirmation", params });
  }

  async function complete(): Promise<void> {
    const body = isBundle ? { bundleId } : { orderId };
    // One optional 3DS step per kitchen, then the final settle.
    const rounds = isBundle ? (bundle?.kitchens.length ?? 1) * 2 + 1 : 3;
    for (let attempt = 0; attempt < rounds; attempt++) {
      const result = await invokeFunction<CompleteResult>("checkout-complete", body);
      if (result.status === "paid" || result.status === "processing") {
        goToConfirmation(confirmationParams(result.status === "paid" ? result.droppedKitchens : undefined));
        return;
      }
      if (result.status === "requires_action") {
        await setStripeAccount(result.stripeAccountId);
        const { error: actionError } = await handleNextAction(result.clientSecret);
        await setStripeAccount();
        if (actionError && actionError.code === "Canceled" && !isBundle) {
          // Let the server see the abandoned verification and release the hold.
          await invokeFunction<CompleteResult>("checkout-complete", body).catch(() => null);
          throw new Error("Card verification was cancelled. Your card hasn't been charged.");
        }
        // Bundle: a cancelled verification fails that kitchen only; the next
        // round drops it and goes ahead with the others.
        continue;
      }
      if (result.status === "failed") {
        throw new Error(`${result.message} Your card hasn't been charged.`);
      }
      if (result.status === "cancelled") {
        throw new Error("This checkout expired. Please go back to your cart and try again.");
      }
      // awaiting_payment right after PaymentSheet succeeded: Stripe hasn't
      // caught up yet. The confirmation screen keeps checking.
      goToConfirmation(confirmationParams());
      return;
    }
    goToConfirmation(confirmationParams());
  }

  /** Why the sheet's payment failed, if it did. On iOS a failed card check
   * (3DS) closes the sheet as if the customer had cancelled it, so ask Stripe. */
  async function sheetFailureMessage(): Promise<string | null> {
    const { paymentIntent } = await retrievePaymentIntent(clientSecret).catch(() => ({ paymentIntent: undefined }));
    if (!paymentIntent || paymentIntent.status !== "RequiresPaymentMethod") return null;
    return paymentIntent.lastPaymentError?.message ?? null;
  }

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const { error: presentError } = await presentPaymentSheet();
      if (presentError) {
        const failure = await sheetFailureMessage();
        if (failure) setError(`${failure} Your card hasn't been charged. Try again or use a different card.`);
        else if (presentError.code !== "Canceled") setError(presentError.message);
        return;
      }
      await complete();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const vendor = breakdown?.vendors[0];
  // How much of the delivery fee goes to the driver (the region's current share).
  const driverShare = useDriverShareNote(
    isBundle ? (bundle?.kitchens.map((k) => k.vendorId) ?? []) : vendor ? [vendor.vendorId] : [],
    isBundle || vendor?.fulfillment === "delivery"
  );

  return (
    <ScrollView
      className="flex-1 bg-cotto-dark"
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, paddingVertical: 48, gap: 24 }}
    >
      <Text className="text-center text-2xl font-bold text-white">Review your order</Text>
      <Text className="text-center text-white/70">{kitchenName}</Text>

      {isBundle && bundle ? (
        <View className="gap-4 rounded-lg border border-white/10 p-4">
          <Text className="text-sm text-white/60">Food ready {formatDayClock(new Date(bundle.deliveryWindowAt), bundle.timeZone)}</Text>
          <View className="gap-1">
            {bundle.kitchens.map((k) => (
              <Row key={k.vendorId} label={k.vendorName} value={formatCents(k.subtotalCents)} />
            ))}
            <Row label="Tax" value={formatCents(bundle.taxCents)} />
          </View>
          <View className="gap-1">
            <Row
              label={`Bundled delivery (${bundle.delivery.stopCount} stops, ${formatDeliveryMiles(bundle.delivery.routeMiles)})`}
              value={formatCents(bundle.deliveryFeeCents)}
            />
            {bundle.retailDeliveryFeeCents > 0 && (
              <Row label={bundle.retailDeliveryFeeLabel ?? "Retail delivery fee"} value={formatCents(bundle.retailDeliveryFeeCents)} />
            )}
            <Text className="text-xs text-white/40">
              Base {formatCents(bundle.delivery.baseDeliveryFeeCents)} + distance {formatCents(bundle.delivery.distanceFeeCents)} + extra
              stops {formatCents(bundle.delivery.stopFeesCents)}
            </Text>
            {driverShare && <Text className="text-xs text-white/60">{driverShare}</Text>}
          </View>
          <View className="h-px bg-white/10" />
          <Row label="Total" value={formatCents(bundle.totalCents)} bold />
          <Text className="text-xs text-white/40">
            You'll see one charge from each kitchen for its food, and {formatCents(bundle.deliveryFeeCents + bundle.retailDeliveryFeeCents)} from Cotto for delivery. If a
            kitchen's charge doesn't go through, that kitchen is left out and the delivery fee goes down to match.
          </Text>
        </View>
      ) : breakdown && vendor ? (
        <View className="gap-4 rounded-lg border border-white/10 p-4">
          <View className="gap-1">
            <Row label="Food subtotal" value={formatCents(vendor.subtotalCents)} />
            <Row label="Tax" value={formatCents(vendor.taxCents)} />
            {vendor.fulfillment === "delivery" ? (
              <Row
                label={vendor.deliveryMiles === null ? "Delivery fee" : `Delivery fee (${formatDeliveryMiles(vendor.deliveryMiles)})`}
                value={formatCents(vendor.deliveryFeeCents)}
              />
            ) : (
              <Row label="Pickup" value="Free" />
            )}
            {breakdown.retailDeliveryFeeCents > 0 && (
              <Row label={breakdown.retailDeliveryFeeLabel ?? "Retail delivery fee"} value={formatCents(breakdown.retailDeliveryFeeCents)} />
            )}
            {vendor.fulfillment === "delivery" && driverShare && <Text className="text-xs text-white/60">{driverShare}</Text>}
          </View>
          <View className="h-px bg-white/10" />
          <Row label="Total" value={formatCents(breakdown.totalCents)} bold />
          {mode === "delivery" && (
            <Text className="text-xs text-white/40">
              You'll see two charges on your card: {formatCents(vendor.subtotalCents + vendor.taxCents)} from {kitchenName} for your food,
              and {formatCents(vendor.deliveryFeeCents + breakdown.retailDeliveryFeeCents)} from Cotto for delivery.
            </Text>
          )}
        </View>
      ) : (
        <Text className="text-center text-white/60">Your total is shown on the next screen.</Text>
      )}

      {error && <Text className="text-center text-red-400">{error}</Text>}
      {!ready ? (
        <ActivityIndicator color="#D96A3E" />
      ) : (
        <Pressable className="w-full items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50" disabled={busy} onPress={pay}>
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text className="font-semibold text-white">
              {totalCents != null ? `Continue to payment · ${formatCents(totalCents)}` : "Continue to payment"}
            </Text>
          )}
        </Pressable>
      )}
      <Pressable className="items-center" disabled={busy} onPress={() => router.back()}>
        <Text className="text-white/60">Cancel</Text>
      </Pressable>
    </ScrollView>
  );
}
