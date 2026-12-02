import { formatCents } from "@cotto/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useKeyboardAwareScroll } from "../../../../src/lib/use-keyboard-aware-scroll";
import { supabase } from "../../../../src/lib/supabase";
import { invokeFunction } from "../../../../src/lib/invoke-function";
import { MessageThread } from "../../../../src/components/message-thread";
import { useApprovedTeamDrivers } from "../../../../src/lib/use-team-drivers";
import { useAuth } from "../../../../src/lib/auth-context";
import { TopBarButton } from "../../../../src/components/top-bar-button";

const STOP_LABELS: Record<string, string> = {
  received: "Kitchen hasn't started",
  confirmed: "Kitchen confirmed",
  preparing: "Kitchen preparing",
  ready: "Ready",
  claimed: "Ready for pickup",
  en_route_to_pickup: "Heading to pickup",
  picked_up: "Picked up",
  en_route_to_customer: "Out for delivery",
  delivered: "Delivered",
  completed: "Delivered",
  cancelled: "Cancelled by the kitchen",
  refunded: "Refunded",
};
const STOP_NEXT: Record<string, { newStatus: string; label: string } | undefined> = {
  claimed: { newStatus: "en_route_to_pickup", label: "Heading here" },
  en_route_to_pickup: { newStatus: "picked_up", label: "Picked up" },
};
const GONE = new Set(["cancelled", "refunded"]);
const PICKED = new Set(["picked_up", "en_route_to_customer", "delivered", "completed"]);

interface Stop {
  id: string;
  status: string;
  bundle_stop_index: number;
  vendors: { storefront_name: string } | null;
  order_items: { id: string; name_snapshot: string; quantity: number }[];
  pickup: { address_line1: string | null; city: string | null; lat: number | null; lng: number | null } | null;
}

/**
 * A claimed bundled delivery (HANDOFF.md §40): pick up each kitchen in any
 * order, then head out and deliver everything at once. One payout.
 */
export default function BundleDelivery() {
  const keyboard = useKeyboardAwareScroll();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const bundleQuery = useQuery({
    queryKey: ["delivery_bundle_detail", id],
    enabled: !!id,
    refetchInterval: 10000,
    queryFn: async () => {
      const { data: bundle, error: bundleError } = await supabase
        .from("delivery_bundles")
        .select("id, status, delivery_window_at, delivery_address, delivery_lat, delivery_lng, delivery_instructions, route_miles")
        .eq("id", id!)
        .single();
      if (bundleError) throw bundleError;
      const { data: claim } = await supabase
        .from("delivery_bundle_claims")
        .select("id, driver_vendor_id, driver_team_member_id, driver_display_name, driver_payout_cents")
        .eq("delivery_bundle_id", id!)
        .is("released_at", null)
        .maybeSingle();
      const { data: rows, error: stopError } = await supabase
        .from("vendor_suborders")
        .select("id, status, bundle_stop_index, vendors(storefront_name), order_items(id, name_snapshot, quantity)")
        .eq("delivery_bundle_id", id!)
        .order("bundle_stop_index");
      if (stopError) throw stopError;
      // Exact kitchen location for the claimed driver (§44).
      const stops = await Promise.all(
        ((rows ?? []) as unknown as Omit<Stop, "pickup">[]).map(async (row) => {
          const { data: pickup } = await supabase.rpc("suborder_pickup_location", { so_id: row.id }).maybeSingle();
          return { ...row, pickup: (pickup as Stop["pickup"]) ?? null };
        })
      );
      return { bundle, claim, stops };
    },
  });

  const firstStopId = bundleQuery.data?.stops.find((s) => !GONE.has(s.status))?.id;
  const customerIdQuery = useQuery({
    queryKey: ["suborder_customer_id", firstStopId],
    enabled: !!firstStopId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("suborder_customer_profile_id", { so_id: firstStopId! });
      if (error) throw error;
      return data as string | null;
    },
  });

  const teamDriversQuery = useApprovedTeamDrivers(bundleQuery.data?.claim?.driver_vendor_id);
  const teamDrivers = teamDriversQuery.data ?? [];
  const ownerNameQuery = useQuery({
    queryKey: ["own_profile_name", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("full_name").eq("id", session!.user.id).single();
      if (error) throw error;
      return data.full_name as string | null;
    },
  });
  const ownerLabel = ownerNameQuery.data?.split(" ")[0] ?? "Me";

  function refresh() {
    setError(null);
    queryClient.invalidateQueries({ queryKey: ["delivery_bundle_detail", id] });
    queryClient.invalidateQueries({ queryKey: ["delivery_claims_queue"] });
    queryClient.invalidateQueries({ queryKey: ["delivery_bundle_claims_history"] });
  }

  const stopTransition = useMutation({
    mutationFn: ({ suborderId, newStatus }: { suborderId: string; newStatus: string }) =>
      invokeFunction("update-delivery-status", { suborderId, newStatus }),
    onSuccess: refresh,
    onError: (err) => setError((err as Error).message),
  });
  const bundleTransition = useMutation({
    mutationFn: (newStatus: "en_route_to_customer" | "delivered") => invokeFunction("update-delivery-status", { bundleId: id, newStatus }),
    onSuccess: refresh,
    onError: (err) => setError((err as Error).message),
  });
  const setDriver = useMutation({
    mutationFn: async (memberId: string | null) => {
      const { error } = await supabase.rpc(
        "set_delivery_bundle_driver",
        memberId ? { p_bundle_id: id!, delivering_member_id: memberId } : { p_bundle_id: id! }
      );
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (err) => setError((err as Error).message),
  });
  const release = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("release_delivery_bundle_claim", { p_bundle_id: id!, reason: "driver cancelled" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["delivery_pool_bundles"] });
      queryClient.invalidateQueries({ queryKey: ["delivery_claims_queue"] });
      router.back();
    },
    onError: (err) => setError((err as Error).message),
  });

  if (bundleQuery.isLoading || !bundleQuery.data) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        {bundleQuery.error ? <Text className="text-white/70">This bundle isn't available.</Text> : <ActivityIndicator color="#D96A3E" />}
      </View>
    );
  }

  const { bundle, claim, stops } = bundleQuery.data;
  const active = stops.filter((s) => !GONE.has(s.status));
  const anyPicked = active.some((s) => PICKED.has(s.status));
  const allPicked = active.length > 0 && active.every((s) => s.status === "picked_up");
  const outForDelivery = active.length > 0 && active.every((s) => s.status === "en_route_to_customer");
  const done = bundle.status === "delivered" || active.every((s) => ["delivered", "completed"].includes(s.status));
  const busy = stopTransition.isPending || bundleTransition.isPending;
  const address = bundle.delivery_address as { line1?: string; city?: string } | null;

  function openMaps(lat: number | null | undefined, lng: number | null | undefined) {
    if (lat == null || lng == null) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`);
  }

  function confirmRelease() {
    Alert.alert("Release this bundle?", "Every kitchen in it goes back into the pool for another driver.", [
      { text: "Cancel", style: "cancel" },
      { text: "Release", style: "destructive", onPress: () => release.mutate() },
    ]);
  }

  return (
    <ScrollView
      ref={keyboard.scrollRef}
      onScroll={keyboard.onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      className="flex-1 bg-cotto-dark"
      contentContainerStyle={{ padding: 24, paddingTop: 64, paddingBottom: 48 + keyboard.keyboardHeight, gap: 16 }}
    >
      <TopBarButton label="← Back" accessibilityLabel="Back" className="self-start" onPress={() => router.back()} />

      <View className="flex-row flex-wrap items-center gap-2">
        <View className="rounded-full bg-cotto-accent px-2 py-0.5">
          <Text className="text-xs font-bold text-white">BUNDLE</Text>
        </View>
        <Text className="flex-1 text-2xl font-bold text-white">
          {active.length} stops · {Number(bundle.route_miles).toFixed(1)} mi
        </Text>
      </View>
      <Text className="text-white/60">
        Food ready by{" "}
        {new Date(bundle.delivery_window_at).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", hour: "numeric", minute: "2-digit" })}
        {claim ? ` · your payout ${formatCents(claim.driver_payout_cents)}` : ""}
      </Text>
      <Text className="text-sm text-white/50">Pick up every kitchen in any order, then deliver everything at once.</Text>

      {claim && (
        <View className="gap-2 rounded-lg bg-white/5 p-4">
          <Text className="font-semibold text-white">Delivering: {claim.driver_display_name ?? ownerLabel}</Text>
          {!anyPicked && teamDrivers.length > 0 && (
            <View className="flex-row flex-wrap gap-2">
              {[{ teamMemberId: null as string | null, displayName: ownerLabel }, ...teamDrivers].map((d) => {
                const selected = (claim.driver_team_member_id ?? null) === d.teamMemberId;
                return (
                  <Pressable
                    key={d.teamMemberId ?? "owner"}
                    disabled={selected || setDriver.isPending}
                    className={`rounded-full border px-3 py-1.5 ${selected ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
                    onPress={() => setDriver.mutate(d.teamMemberId)}
                  >
                    <Text className={selected ? "text-cotto-accent" : "text-white/70"}>{d.displayName}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      )}

      {stops.map((stop) => {
        const next = STOP_NEXT[stop.status];
        const gone = GONE.has(stop.status);
        const waiting = ["received", "confirmed", "preparing", "ready"].includes(stop.status);
        return (
          <View key={stop.id} className={`gap-2 rounded-lg p-4 ${gone ? "bg-white/5 opacity-60" : "bg-white/5"}`}>
            <View className="flex-row items-start justify-between gap-3">
              <Text className="flex-1 font-semibold text-white">{stop.vendors?.storefront_name ?? "Kitchen"}</Text>
              <Text className={`text-sm ${PICKED.has(stop.status) ? "text-cotto-accent" : "text-white/60"}`}>
                {STOP_LABELS[stop.status] ?? stop.status}
              </Text>
            </View>
            {stop.pickup?.address_line1 && !gone && (
              <Text className="text-sm text-white/60">
                {stop.pickup.address_line1}
                {stop.pickup.city ? `, ${stop.pickup.city}` : ""}
              </Text>
            )}
            <Text className="text-sm text-white/50">{stop.order_items.map((i) => `${i.quantity}x ${i.name_snapshot}`).join(", ")}</Text>
            {waiting && <Text className="text-xs text-white/40">You can pick this up once the kitchen marks it ready.</Text>}
            {!gone && !PICKED.has(stop.status) && (
              <View className="flex-row flex-wrap gap-2">
                <Pressable className="flex-1 items-center rounded-lg border border-white/20 py-2" onPress={() => openMaps(stop.pickup?.lat, stop.pickup?.lng)}>
                  <Text className="text-white">Open in Maps</Text>
                </Pressable>
                {next && (
                  <Pressable
                    className="flex-1 items-center rounded-lg bg-cotto-accent py-2 disabled:opacity-50"
                    disabled={busy}
                    onPress={() => stopTransition.mutate({ suborderId: stop.id, newStatus: next.newStatus })}
                  >
                    <Text className="font-semibold text-white">{next.label}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })}

      <View className="gap-2 rounded-lg border border-white/10 p-4">
        <Text className="font-semibold text-white">Drop-off</Text>
        {address?.line1 && (
          <Text className="text-white/70">
            {address.line1}
            {address.city ? `, ${address.city}` : ""}
          </Text>
        )}
        {bundle.delivery_instructions && <Text className="text-white/60">Instructions: {bundle.delivery_instructions}</Text>}
        <Pressable className="items-center rounded-lg border border-white/20 py-2" onPress={() => openMaps(bundle.delivery_lat, bundle.delivery_lng)}>
          <Text className="text-white">Open in Maps (the customer)</Text>
        </Pressable>
      </View>

      {error && <Text className="text-red-400">{error}</Text>}

      <View className="gap-2">
        {done ? (
          <Text className="text-center font-semibold text-cotto-accent">Delivered. Thanks!</Text>
        ) : outForDelivery ? (
          <Pressable className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50" disabled={busy} onPress={() => bundleTransition.mutate("delivered")}>
            {bundleTransition.isPending ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Mark everything delivered</Text>}
          </Pressable>
        ) : (
          <Pressable
            className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
            disabled={busy || !allPicked}
            onPress={() => bundleTransition.mutate("en_route_to_customer")}
          >
            {bundleTransition.isPending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text className="font-semibold text-white">
                {allPicked ? "Out for delivery" : `Out for delivery (pick up ${active.filter((s) => !PICKED.has(s.status)).length} more first)`}
              </Text>
            )}
          </Pressable>
        )}
        {!anyPicked && !done && (
          <Pressable className="items-center rounded-lg border border-red-400/50 py-3 disabled:opacity-50" disabled={release.isPending} onPress={confirmRelease}>
            {release.isPending ? <ActivityIndicator color="#D96A3E" /> : <Text className="text-red-400">Release bundle</Text>}
          </Pressable>
        )}
      </View>

      {firstStopId && customerIdQuery.data && <MessageThread vendorSuborderId={firstStopId} otherProfileId={customerIdQuery.data} />}
    </ScrollView>
  );
}
