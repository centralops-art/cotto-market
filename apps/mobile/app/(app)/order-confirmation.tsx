import { formatCents } from "@cotto/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { supabase } from "../../src/lib/supabase";
import { useStateInfo } from "../../src/lib/use-state-info";
import { PickupAddressLink } from "../../src/components/pickup-address-link";
import { formatDateTime, formatDayClock } from "../../src/features/cart/time";

interface ConfirmationSuborder {
  id: string;
  fulfillment: string;
  status: string;
  pickup_at: string | null;
  delivery_window_at: string | null;
  vendors: { storefront_name: string; regions: { time_zone: string } | null } | null;
}

/**
 * After payment. `orderId` for one kitchen; `bundleId` for a bundled delivery
 * (§40), with `dropped` = names of kitchens whose charge failed ("|"-joined).
 */
export default function OrderConfirmation() {
  const { orderId, bundleId, dropped } = useLocalSearchParams<{ orderId?: string; bundleId?: string; dropped?: string }>();
  const router = useRouter();

  const orderQuery = useQuery({
    queryKey: ["order_confirmation", orderId],
    enabled: !!orderId && !bundleId,
    // Payment succeeded client-side already -- this polls briefly until the
    // order is marked paid (checkout-complete / webhooks).
    refetchInterval: (query) => (query.state.data?.status === "paid" ? false : 1500),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, vendor_suborders(*, vendors(storefront_name, regions(time_zone)))")
        .eq("id", orderId!)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const bundleQuery = useQuery({
    queryKey: ["bundle_confirmation", bundleId],
    enabled: !!bundleId,
    refetchInterval: (query) => (query.state.data && query.state.data.bundle.status !== "pending_payment" ? false : 1500),
    queryFn: async () => {
      const { data: bundle, error } = await supabase
        .from("delivery_bundles")
        .select("id, status, delivery_window_at, charged_delivery_fee_cents, delivery_fee_cents, retail_delivery_fee_cents, retail_delivery_fee_state, regions(time_zone)")
        .eq("id", bundleId!)
        .single();
      if (error) throw error;
      const { data: stops, error: stopError } = await supabase
        .from("vendor_suborders")
        .select("id, fulfillment, status, pickup_at, delivery_window_at, vendors(storefront_name, regions(time_zone)), orders(status, total_cents)")
        .eq("delivery_bundle_id", bundleId!)
        .order("bundle_stop_index");
      if (stopError) throw stopError;
      return { bundle, stops: (stops ?? []) as unknown as (ConfirmationSuborder & { orders: { status: string; total_cents: number } | null })[] };
    },
  });

  const isPaid = bundleId
    ? !!bundleQuery.data && ["active", "delivered"].includes(bundleQuery.data.bundle.status)
    : orderQuery.data?.status === "paid";
  const bundleFailed = bundleQuery.data?.bundle.status === "cancelled";

  // Direct charges (§39): paying removes only the paid kitchens' items from
  // the cart server-side, so refresh the cart and badge once paid.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!isPaid) return;
    for (const key of ["cart", "cart_items", "cart_badge_count", "cart_item_count"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [isPaid, queryClient]);

  const order = orderQuery.data;
  const suborders: ConfirmationSuborder[] = bundleId
    ? (bundleQuery.data?.stops ?? []).filter((s) => s.orders?.status === "paid")
    : ((order?.vendor_suborders ?? []) as unknown as ConfirmationSuborder[]);
  const droppedNames = (dropped ?? "").split("|").filter(Boolean);
  const loaded = bundleId ? !!bundleQuery.data : !!order;
  const totalCents = bundleId
    ? (bundleQuery.data?.stops ?? []).filter((s) => s.orders?.status === "paid").reduce((sum, s) => sum + (s.orders?.total_cents ?? 0), 0) +
      (bundleQuery.data?.bundle.charged_delivery_fee_cents ?? 0) +
      (bundleQuery.data?.bundle.retail_delivery_fee_cents ?? 0)
    : (order?.total_cents ?? 0);
  const rdfState = useStateInfo(bundleQuery.data?.bundle.retail_delivery_fee_state);

  return (
    <ScrollView className="flex-1 bg-cotto-dark" contentContainerStyle={{ padding: 24, paddingTop: 80, gap: 16, flexGrow: 1 }}>
      <Text className="text-center text-3xl font-bold text-cotto-accent">
        {bundleFailed ? "Payment didn't go through" : isPaid ? "Order confirmed!" : "Confirming your order..."}
      </Text>

      {!loaded ? (
        <ActivityIndicator color="#D96A3E" />
      ) : bundleFailed ? (
        <Text className="text-center text-white/70">None of the kitchens could be charged, so nothing was charged. Your cart is unchanged.</Text>
      ) : (
        <>
          <Text className="text-center text-white/70">
            {isPaid
              ? bundleId
                ? `One driver will bring everything. Food ready ${formatDayClock(new Date(bundleQuery.data!.bundle.delivery_window_at), bundleQuery.data!.bundle.regions?.time_zone)}.`
                : "Thanks for your order -- you'll hear from each vendor as they prepare it."
              : "Your payment went through. We're wrapping up the order details now."}
          </Text>

          {droppedNames.length > 0 && (
            <View className="rounded-lg border border-amber-300/40 bg-amber-300/10 p-3">
              <Text className="text-amber-200">
                {droppedNames.join(", ")} couldn't be charged, so {droppedNames.length === 1 ? "it was" : "they were"} left out of this
                delivery and {droppedNames.length === 1 ? "is" : "are"} still in your cart. The delivery fee was lowered to match.
              </Text>
            </View>
          )}

          <View className="mt-4 gap-3">
            {suborders.map((suborder) => (
              <View key={suborder.id} className="rounded-lg bg-white/5 p-4">
                <Text className="font-semibold text-white">{suborder.vendors?.storefront_name ?? "Vendor"}</Text>
                <Text className="text-sm text-white/60">
                  {suborder.fulfillment === "pickup"
                    ? `Pickup${suborder.pickup_at ? " at " + formatDateTime(new Date(suborder.pickup_at), suborder.vendors?.regions?.time_zone) : ""}`
                    : suborder.delivery_window_at
                      ? `Delivery, food ready ${formatDayClock(new Date(suborder.delivery_window_at), suborder.vendors?.regions?.time_zone)}`
                      : "Delivery"}
                </Text>
                {/* Only once paid: the address is returned to the customer of a paid order. */}
                {suborder.fulfillment === "pickup" && isPaid && (
                  <PickupAddressLink suborderId={suborder.id} className="mt-1 text-sm text-white/60" />
                )}
              </View>
            ))}
          </View>

          {bundleId && isPaid && (
            <View className="flex-row justify-between">
              <Text className="text-white/70">Bundled delivery</Text>
              <Text className="text-white">{formatCents(bundleQuery.data?.bundle.charged_delivery_fee_cents ?? 0)}</Text>
            </View>
          )}
          {bundleId && isPaid && (bundleQuery.data?.bundle.retail_delivery_fee_cents ?? 0) > 0 && (
            <View className="flex-row justify-between">
              <Text className="text-white/70">{rdfState ? `${rdfState.name} retail delivery fee` : "Retail delivery fee"}</Text>
              <Text className="text-white">{formatCents(bundleQuery.data?.bundle.retail_delivery_fee_cents ?? 0)}</Text>
            </View>
          )}
          <View className="mt-4 flex-row justify-between border-t border-white/10 pt-4">
            <Text className="text-white/70">Total charged</Text>
            <Text className="font-semibold text-white">{formatCents(totalCents)}</Text>
          </View>
        </>
      )}

      <Pressable className="mt-8 items-center rounded-lg bg-cotto-accent py-3" onPress={() => router.replace("/(app)/(tabs)")}>
        <Text className="font-semibold text-white">Continue browsing</Text>
      </Pressable>
    </ScrollView>
  );
}
