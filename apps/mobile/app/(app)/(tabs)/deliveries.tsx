import { calculateDeliverySplit, formatCents } from "@cotto/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Switch, Text, View } from "react-native";
import { supabase } from "../../../src/lib/supabase";
import { useAuth } from "../../../src/lib/auth-context";
import { NewMessageTag } from "../../../src/components/new-message-tag";
import { useUnreadMessages } from "../../../src/lib/use-unread-messages";
import { haversineMiles } from "../../../src/lib/geo";
import { useApprovedTeamDrivers } from "../../../src/lib/use-team-drivers";
import { formatReadyBy } from "../../../src/lib/ready-by";
import { PoolMap, type PoolMapJob } from "../../../src/features/deliveries/pool-map";

type Coords = { lat: number; lng: number };
type LocationStatus = "idle" | "requesting" | "granted" | "denied";
type Tab = "available" | "queue" | "history";

const LOCATION_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Location request timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Bundled delivery (HANDOFF.md §40): one row per bundle from pool_delivery_bundles (0072).
interface PoolBundle {
  delivery_bundle_id: string;
  delivery_window_at: string;
  stop_count: number;
  ready_stop_count: number;
  route_miles: number;
  driver_payout_estimate_cents: number;
  dropoff_lat: number;
  dropoff_lng: number;
  stops: { suborder_id: string; vendor_id: string; storefront_name: string; status: string; stop_index: number; lat: number; lng: number }[];
}


const QUEUE_STATUS_LABELS: Record<string, string> = {
  claimed: "Claimed",
  en_route_to_pickup: "Heading to pickup",
  picked_up: "Picked up",
  en_route_to_customer: "Out for delivery",
};

export default function Deliveries() {
  const { session } = useAuth();
  const router = useRouter();
  const unread = useUnreadMessages();
  const queryClient = useQueryClient();
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>("idle");
  const [tab, setTab] = useState<Tab>("available");
  // The pool map takes the drag while a finger is on it (same as the cart map).
  const [mapTouched, setMapTouched] = useState(false);

  // Distinct key from ["vendor", ...] / ["vendor_for_kitchen", ...] -- see
  // this codebase's query-key-per-select-shape rule (HANDOFF §9 bug #1).
  const vendorQuery = useQuery({
    queryKey: ["vendor_for_deliveries", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendors")
        .select("id, storefront_name, region_id, regions(name, delivery_payout_split_pct, delivery_conflict_rule, time_zone)")
        .eq("owner_profile_id", session!.user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const vendor = vendorQuery.data;
  const splitPct = vendor?.regions?.delivery_payout_split_pct ?? 80;
  const conflictRule = vendor?.regions?.delivery_conflict_rule ?? "soft_warning";

  const profileQuery = useQuery({
    queryKey: ["delivery_profile_for_deliveries", vendor?.id],
    enabled: !!vendor,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_delivery_profiles")
        .select("id, on_duty")
        .eq("vendor_id", vendor!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const profile = profileQuery.data;

  // Who is delivering (migration 0060): the account owner (null) or an
  // approved family/team-member driver. Remembered per phone, since a family
  // member signed in on their own phone will pick themselves once and keep it.
  const teamDriversQuery = useApprovedTeamDrivers(vendor?.id);
  const teamDrivers = teamDriversQuery.data ?? [];
  const [deliveringMemberId, setDeliveringMemberId] = useState<string | null>(null);
  const deliveringStorageKey = vendor ? `cotto.deliveringMember.${vendor.id}` : null;

  useEffect(() => {
    if (!deliveringStorageKey) return;
    AsyncStorage.getItem(deliveringStorageKey)
      .then((stored) => setDeliveringMemberId(stored || null))
      .catch(() => {});
  }, [deliveringStorageKey]);

  // A remembered member who has since been removed or suspended falls back
  // to the owner rather than failing every claim.
  const effectiveMemberId =
    deliveringMemberId && teamDrivers.some((d) => d.teamMemberId === deliveringMemberId) ? deliveringMemberId : null;

  function chooseDeliverer(memberId: string | null) {
    setDeliveringMemberId(memberId);
    if (deliveringStorageKey) {
      (memberId ? AsyncStorage.setItem(deliveringStorageKey, memberId) : AsyncStorage.removeItem(deliveringStorageKey)).catch(
        () => {}
      );
    }
  }

  const ownerNameQuery = useQuery({
    queryKey: ["own_profile_name", session?.user.id],
    enabled: !!session && teamDrivers.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("full_name").eq("id", session!.user.id).single();
      if (error) throw error;
      return data.full_name as string | null;
    },
  });
  const ownerLabel = ownerNameQuery.data?.split(" ")[0] ?? "Me";

  const toggleOnDuty = useMutation({
    mutationFn: async (value: boolean) => {
      if (!profile) return;
      const { error } = await supabase.from("vendor_delivery_profiles").update({ on_duty: value }).eq("id", profile.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["delivery_profile_for_deliveries", vendor?.id] });
      await queryClient.invalidateQueries({ queryKey: ["delivery_pool", vendor?.id] });
    },
  });

  // Used only to decide the claim confirm-dialog's copy (and, for hard_block
  // regions, whether to attempt the claim at all) -- own query key, not
  // shared with kitchen.tsx's own suborder queries.
  const openKitchenOrdersQuery = useQuery({
    queryKey: ["driver_open_kitchen_orders", vendor?.id],
    enabled: !!vendor,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("vendor_suborders")
        .select("id", { count: "exact", head: true })
        .eq("vendor_id", vendor!.id)
        .in("status", ["received", "confirmed", "preparing"]);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const requestLocation = useCallback(async () => {
    setLocationStatus("requesting");
    try {
      // App-level permission can stay "granted" even after the user turns
      // system Location Services off entirely -- check that separately, or
      // getCurrentPositionAsync below hangs/rejects on some devices without
      // ever surfacing a usable state.
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setLocationStatus("denied");
        return;
      }
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationStatus("denied");
        return;
      }
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        LOCATION_TIMEOUT_MS
      );
      setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
      setLocationStatus("granted");
    } catch {
      // Any failure here (permission revoked mid-flight, services disabled,
      // the OS prompt dismissed, a timeout) should land on the same visible
      // "location required" state with a retry button -- never leave the
      // screen stuck on the loading spinner indefinitely.
      setLocationStatus("denied");
    }
  }, []);

  // GPS is read once per focus/pull-to-refresh, not on every 10s poll tick --
  // re-acquiring GPS that often is unnecessary battery drain for a list
  // screen. Only the pool query itself polls every 10s, reusing the last
  // coordinate for distance math.
  useFocusEffect(
    useCallback(() => {
      requestLocation();
    }, [requestLocation])
  );

  const poolQuery = useQuery({
    queryKey: ["delivery_pool", vendor?.id],
    enabled: !!vendor && locationStatus === "granted" && tab === "available",
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_suborders")
        .select("id, vendor_id, delivery_fee_cents, ready_at, vendors(storefront_name)")
        .eq("fulfillment", "delivery")
        .eq("status", "ready")
        .is("delivery_bundle_id", null);
      if (error) throw error;

      // Kitchen coordinates aren't readable from vendors directly (§44);
      // pool_pickup_coords returns them rounded to ~100 m for pool rows, and
      // pool_dropoff_coords (0094) does the same for the drop-off, so the
      // list and the map only ever see approximate points before a claim.
      const ids = (data ?? []).map((row) => row.id);
      const empty = { data: [] as { suborder_id: string; lat: number; lng: number }[] };
      const [pickupRes, dropoffRes] = ids.length
        ? await Promise.all([
            supabase.rpc("pool_pickup_coords", { so_ids: ids }),
            supabase.rpc("pool_dropoff_coords", { so_ids: ids }),
          ])
        : [{ ...empty, error: null }, { ...empty, error: null }];
      if (pickupRes.error) throw pickupRes.error;
      if (dropoffRes.error) throw dropoffRes.error;
      const coordsById = new Map((pickupRes.data ?? []).map((c) => [c.suborder_id, { lat: c.lat, lng: c.lng }]));
      const dropoffById = new Map((dropoffRes.data ?? []).map((c) => [c.suborder_id, { lat: c.lat, lng: c.lng }]));

      // The select above also returns rows the caller can read for other
      // reasons: their own order as the customer, or (paid) as the kitchen
      // (vendor_suborders_select, 0025). Those aren't jobs they can claim.
      // pool_pickup_coords answers only for pool-eligible rows
      // (can_view_pool_suborder), so keep just those (founder 2026-12-11:
      // a customer's own order showed as a job with no distances or map).
      const eligible = (data ?? []).filter((row) => coordsById.has(row.id));

      const withNames = await Promise.all(
        eligible.map(async (row) => {
          const { data: firstName } = await supabase.rpc("pool_suborder_customer_first_name", { so_id: row.id });
          return {
            ...row,
            customerFirstName: firstName as string | null,
            pickupCoords: coordsById.get(row.id) ?? null,
            dropoffCoords: dropoffById.get(row.id) ?? null,
          };
        })
      );
      return withNames;
    },
  });

  const bundlePoolQuery = useQuery({
    queryKey: ["delivery_pool_bundles", vendor?.id],
    enabled: !!vendor && locationStatus === "granted" && tab === "available",
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("pool_delivery_bundles");
      if (error) throw error;
      return (data ?? []) as unknown as PoolBundle[];
    },
  });

  // Base table is vendor_suborders, not delivery_claims -- a successfully
  // delivered/completed claim's released_at stays null forever (it was
  // never released, it finished normally), so filtering on delivery_claims
  // alone would keep completed deliveries in "My Queue" permanently
  // alongside genuinely active ones. Filtering on the suborder's own status
  // is the correct signal for "still in progress" (same reasoning already
  // used in cron-stuck-delivery-watchdog's query).
  const queueQuery = useQuery({
    queryKey: ["delivery_claims_queue", vendor?.id],
    enabled: !!vendor && tab === "queue",
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_suborders")
        .select("id, status, delivery_bundle_id, vendors(storefront_name), delivery_claims!inner(id, claimed_at, driver_display_name)")
        .eq("delivery_claims.driver_vendor_id", vendor!.id)
        .is("delivery_claims.released_at", null)
        .in("status", ["received", "confirmed", "preparing", "ready", "claimed", "en_route_to_pickup", "picked_up", "en_route_to_customer"])
        .order("claimed_at", { foreignTable: "delivery_claims", ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const historyQuery = useQuery({
    queryKey: ["delivery_claims_history", vendor?.id],
    enabled: !!vendor && tab === "history",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_suborders")
        .select(
          "id, status, vendors(storefront_name), delivery_claims!inner(id, claimed_at, delivered_at, released_at, driver_payout_cents)"
        )
        .eq("delivery_claims.driver_vendor_id", vendor!.id)
        .is("delivery_bundle_id", null)
        .not("status", "in", "(claimed,en_route_to_pickup,picked_up,en_route_to_customer)")
        .order("claimed_at", { foreignTable: "delivery_claims", ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

  const bundleHistoryQuery = useQuery({
    queryKey: ["delivery_bundle_claims_history", vendor?.id],
    enabled: !!vendor && tab === "history",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("delivery_bundle_claims")
        .select("id, claimed_at, delivered_at, released_at, driver_payout_cents, delivery_bundle_id")
        .eq("driver_vendor_id", vendor!.id)
        .or("released_at.not.is.null,delivered_at.not.is.null")
        .order("claimed_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const claimBundle = useMutation({
    mutationFn: async (bundleId: string) => {
      const { error } = await supabase.rpc(
        "claim_delivery_bundle",
        effectiveMemberId ? { p_bundle_id: bundleId, delivering_member_id: effectiveMemberId } : { p_bundle_id: bundleId }
      );
      if (error) throw error;
    },
    onSuccess: async (_data, bundleId) => {
      await queryClient.invalidateQueries({ queryKey: ["delivery_pool_bundles", vendor?.id] });
      await queryClient.invalidateQueries({ queryKey: ["delivery_claims_queue", vendor?.id] });
      router.push({ pathname: "/(app)/deliveries/bundle/[id]", params: { id: bundleId } });
    },
    onError: (err) => Alert.alert("Couldn't claim this bundle", (err as Error).message),
  });

  const claim = useMutation({
    mutationFn: async (suborderId: string) => {
      // Only send delivering_member_id when a family member is picked, so a
      // plain owner claim is the exact same call older builds make.
      const { data, error } = await supabase.rpc(
        "claim_delivery",
        effectiveMemberId ? { so_id: suborderId, delivering_member_id: effectiveMemberId } : { so_id: suborderId }
      );
      if (error) throw error;
      return data;
    },
    onSuccess: async (_data, suborderId) => {
      await queryClient.invalidateQueries({ queryKey: ["delivery_pool", vendor?.id] });
      await queryClient.invalidateQueries({ queryKey: ["delivery_claims_queue", vendor?.id] });
      // Best-effort -- keeps the claim's critical path free of an external
      // HTTP call. ETA shows "Calculating..." on the detail screen until
      // this lands.
      supabase.functions.invoke("compute-delivery-eta", { body: { suborderId } }).catch(() => {});
      router.push({ pathname: "/(app)/deliveries/[id]", params: { id: suborderId } });
    },
    onError: (err) => Alert.alert("Couldn't claim this order", (err as Error).message),
  });

  function confirmAndClaim(suborderId: string, isOwnOrder: boolean, doClaim: () => void = () => claim.mutate(suborderId)) {
    const openCount = openKitchenOrdersQuery.data ?? 0;
    // Delivering your own order (often a family member while the cook keeps
    // cooking) is exempt from the kitchen-conflict rule -- claim_delivery
    // skips it server-side too (migration 0060).
    if (openCount === 0 || isOwnOrder) {
      doClaim();
      return;
    }
    const regionName = vendor?.regions?.name ?? "This region";
    const plural = openCount === 1 ? "order" : "orders";
    if (conflictRule === "hard_block") {
      Alert.alert(
        "Finish your kitchen orders first",
        `You have ${openCount} ${plural} still in your kitchen queue. ${regionName} requires you to finish those before claiming a delivery.`
      );
      return;
    }
    Alert.alert(
      "Claim this delivery?",
      `You still have ${openCount} ${plural} in your own kitchen queue. Claiming this delivery won't block you from finishing them, but juggling both may slow you down.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Claim", onPress: doClaim },
      ]
    );
  }

  async function onRefresh() {
    await Promise.all([requestLocation(), poolQuery.refetch(), bundlePoolQuery.refetch()]);
  }

  const cards = (poolQuery.data ?? [])
    .map((row) => {
      const pickupVendor = row.vendors as unknown as { storefront_name: string } | null;
      const pickup = row.pickupCoords;
      const distanceToPickup = coords && pickup ? haversineMiles(coords, pickup) : null;
      const distancePickupToDropoff = pickup && row.dropoffCoords ? haversineMiles(pickup, row.dropoffCoords) : null;
      const { driverPayoutCents } = calculateDeliverySplit(row.delivery_fee_cents, splitPct);
      return {
        id: row.id,
        pickup,
        isOwnOrder: row.vendor_id === vendor?.id,
        vendorName: pickupVendor?.storefront_name ?? "Unknown vendor",
        distanceToPickup,
        distancePickupToDropoff,
        payoutCents: driverPayoutCents,
        customerFirstName: row.customerFirstName,
      };
    })
    .sort((a, b) => (a.distanceToPickup ?? Infinity) - (b.distanceToPickup ?? Infinity));

  const bundleCards = (bundlePoolQuery.data ?? []).map((b) => {
    const ready = b.stops.filter((st) => st.status === "ready");
    const nearestReady = coords
      ? Math.min(...ready.map((st) => haversineMiles(coords, { lat: st.lat, lng: st.lng })))
      : null;
    return { ...b, distanceToPickup: nearestReady != null && Number.isFinite(nearestReady) ? nearestReady : null };
  });

  const mapJobs: PoolMapJob[] = [
    ...bundleCards.map((b) => ({
      kind: "bundle" as const,
      id: b.delivery_bundle_id,
      title: `Bundle · ${b.stop_count} stops`,
      detail: b.stops.map((st) => st.storefront_name).join(" → "),
      payoutCents: b.driver_payout_estimate_cents,
      pickups: b.stops.map((st) => ({ lat: Number(st.lat), lng: Number(st.lng) })),
      onClaim: () =>
        confirmAndClaim(b.delivery_bundle_id, b.stops.every((st) => st.vendor_id === vendor?.id), () =>
          claimBundle.mutate(b.delivery_bundle_id)
        ),
    })),
    ...cards
      .filter((card) => card.pickup)
      .map((card) => ({
        kind: "single" as const,
        id: card.id,
        title: `${card.vendorName}${card.isOwnOrder ? " (your order)" : ""}`,
        detail: `For ${card.customerFirstName ?? "a customer"}${card.distanceToPickup != null ? ` · ${card.distanceToPickup.toFixed(1)} mi to pickup` : ""}`,
        payoutCents: card.payoutCents,
        pickups: [card.pickup!],
        onClaim: () => confirmAndClaim(card.id, card.isOwnOrder),
      })),
  ];

  // Queue: bundled kitchens collapse into one row per bundle.
  const queueRows: ({ kind: "single"; so: NonNullable<typeof queueQuery.data>[number] } | { kind: "bundle"; bundleId: string; stops: NonNullable<typeof queueQuery.data> })[] = [];
  for (const so of queueQuery.data ?? []) {
    const bundleId = (so as { delivery_bundle_id: string | null }).delivery_bundle_id;
    if (!bundleId) {
      if (["claimed", "en_route_to_pickup", "picked_up", "en_route_to_customer"].includes(so.status)) queueRows.push({ kind: "single", so });
      continue;
    }
    const existing = queueRows.find((r) => r.kind === "bundle" && r.bundleId === bundleId);
    if (existing && existing.kind === "bundle") existing.stops.push(so);
    else queueRows.push({ kind: "bundle", bundleId, stops: [so] });
  }

  if (vendorQuery.isLoading || profileQuery.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        <ActivityIndicator color="#D96A3E" />
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-cotto-dark"
      scrollEnabled={!mapTouched}
      contentContainerStyle={{ padding: 24, paddingTop: 64, paddingBottom: 48, gap: 12 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={onRefresh} tintColor="#D96A3E" />}
    >
      <Text className="text-2xl font-bold text-white">Deliveries</Text>

      <View className="flex-row items-center justify-between rounded-lg bg-white/5 p-4">
        <View className="flex-1 pr-3">
          <Text className="font-semibold text-white">Delivery Mode</Text>
          <Text className="text-sm text-white/60">{profile?.on_duty ? "On -- visible in the pool" : "Off"}</Text>
        </View>
        <Switch
          value={profile?.on_duty ?? false}
          disabled={!profile || toggleOnDuty.isPending}
          onValueChange={(value) => toggleOnDuty.mutate(value)}
        />
      </View>

      {teamDrivers.length > 0 && (
        <View className="gap-2 rounded-lg bg-white/5 p-4">
          <Text className="font-semibold text-white">Who's delivering?</Text>
          <Text className="text-sm text-white/60">New claims from this phone are delivered by:</Text>
          <View className="flex-row flex-wrap gap-2">
            {[{ teamMemberId: null as string | null, displayName: ownerLabel }, ...teamDrivers].map((d) => {
              const selected = effectiveMemberId === d.teamMemberId;
              return (
                <Pressable
                  key={d.teamMemberId ?? "owner"}
                  className={`rounded-full border px-3 py-1.5 ${selected ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
                  onPress={() => chooseDeliverer(d.teamMemberId)}
                >
                  <Text className={selected ? "text-cotto-accent" : "text-white/70"}>{d.displayName}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <View className="flex-row flex-wrap gap-2">
        {(["available", "queue", "history"] as Tab[]).map((t) => (
          <Pressable
            key={t}
            className={`rounded-full border px-3 py-1.5 ${tab === t ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
            onPress={() => setTab(t)}
          >
            <Text className={tab === t ? "text-cotto-accent" : "text-white/70"}>
              {t === "available" ? "Available" : t === "queue" ? "My Queue" : "History"}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === "available" &&
        (locationStatus === "denied" ? (
          <View className="mt-6 items-center gap-3 rounded-lg bg-white/5 p-6">
            <Text className="text-center text-white/70">
              Location access is required to see distances in the delivery pool. Make sure Location Services are
              turned on for Cotto in your phone's settings, then try again.
            </Text>
            <Pressable className="items-center rounded-lg bg-cotto-accent px-4 py-2" onPress={requestLocation}>
              <Text className="font-semibold text-white">Try again</Text>
            </Pressable>
          </View>
        ) : !profile?.on_duty ? (
          <Text className="mt-6 text-white/60">Turn on Delivery Mode to see available orders.</Text>
        ) : locationStatus !== "granted" || poolQuery.isLoading ? (
          <ActivityIndicator color="#D96A3E" className="mt-6" />
        ) : cards.length === 0 && bundleCards.length === 0 ? (
          <Text className="mt-6 text-white/60">No available orders right now.</Text>
        ) : (
          [
            <PoolMap
              key="pool-map"
              jobs={mapJobs}
              driver={coords}
              claiming={claim.isPending || claimBundle.isPending}
              onGestureChange={setMapTouched}
            />,
            ...bundleCards.map((b) => (
              <View key={`bundle-${b.delivery_bundle_id}`} className="gap-2 rounded-lg border border-cotto-accent/60 bg-white/5 p-4">
                <View className="flex-row flex-wrap items-center gap-2">
                  <View className="rounded-full bg-cotto-accent px-2 py-0.5">
                    <Text className="text-xs font-bold text-white">BUNDLE</Text>
                  </View>
                  <Text className="flex-1 font-semibold text-white">
                    {b.stop_count} stops · {Number(b.route_miles).toFixed(1)} mi route
                  </Text>
                  <Text className="font-semibold text-cotto-accent">Est. {formatCents(b.driver_payout_estimate_cents)}</Text>
                </View>
                <Text className="text-sm text-white/70">{b.stops.map((st) => st.storefront_name).join(" → ")}</Text>
                <Text className="text-sm text-white/60">
                  {b.ready_stop_count} of {b.stop_count} kitchens ready · food ready by {formatReadyBy(b.delivery_window_at, vendor?.regions?.time_zone)}
                  {b.distanceToPickup != null ? ` · ${b.distanceToPickup.toFixed(1)} mi to nearest ready kitchen` : ""}
                </Text>
                <Text className="text-xs text-white/40">
                  One payout for the whole run. You pick up every kitchen, then deliver once. Kitchens not ready yet join your claim when they are.
                </Text>
                <Pressable
                  className="mt-1 items-center rounded-lg bg-cotto-accent py-2 disabled:opacity-50"
                  disabled={claimBundle.isPending || claim.isPending}
                  onPress={() =>
                    confirmAndClaim(b.delivery_bundle_id, b.stops.every((st) => st.vendor_id === vendor?.id), () =>
                      claimBundle.mutate(b.delivery_bundle_id)
                    )
                  }
                >
                  {claimBundle.isPending ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Claim bundle</Text>}
                </Pressable>
              </View>
            )),
            ...cards.map((card) => (
            <View key={card.id} className="gap-2 rounded-lg bg-white/5 p-4">
              <View className="flex-row items-start justify-between gap-3">
                <Text className="flex-1 font-semibold text-white">
                  {card.vendorName}
                  {card.isOwnOrder ? " (your order)" : ""}
                </Text>
                <Text className="font-semibold text-cotto-accent">Est. {formatCents(card.payoutCents)}</Text>
              </View>
              <Text className="text-sm text-white/60">
                {card.distanceToPickup != null ? `${card.distanceToPickup.toFixed(1)} mi to pickup` : "— mi to pickup"}
                {" · "}
                {card.distancePickupToDropoff != null ? `${card.distancePickupToDropoff.toFixed(1)} mi to drop-off` : "— mi to drop-off"}
              </Text>
              <Text className="text-xs text-white/40">For {card.customerFirstName ?? "a customer"}</Text>
              <Pressable
                className="mt-1 items-center rounded-lg bg-cotto-accent py-2 disabled:opacity-50"
                disabled={claim.isPending}
                onPress={() => confirmAndClaim(card.id, card.isOwnOrder)}
              >
                {claim.isPending ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Claim</Text>}
              </Pressable>
            </View>
          )),
          ]
        ))}

      {tab === "queue" &&
        (queueQuery.isLoading ? (
          <ActivityIndicator color="#D96A3E" className="mt-6" />
        ) : queueRows.length === 0 ? (
          <Text className="mt-6 text-white/60">No claimed deliveries right now.</Text>
        ) : (
          queueRows.map((row) => {
            if (row.kind === "bundle") {
              const pickedUp = row.stops.filter((st) => ["picked_up", "en_route_to_customer"].includes(st.status)).length;
              return (
                <Pressable
                  key={`bundle-${row.bundleId}`}
                  className="gap-1 rounded-lg border border-cotto-accent/60 bg-white/5 p-4"
                  onPress={() => router.push({ pathname: "/(app)/deliveries/bundle/[id]", params: { id: row.bundleId } })}
                >
                  <Text className="font-semibold text-white">Bundle · {row.stops.length} kitchens</Text>
                  <Text className="text-sm text-white/60">
                    {row.stops.map((st) => (st.vendors as unknown as { storefront_name: string } | null)?.storefront_name ?? "Kitchen").join(", ")}
                  </Text>
                  <Text className="text-sm text-white/60">
                    {row.stops.some((st) => st.status === "en_route_to_customer") ? "Out for delivery" : `${pickedUp} of ${row.stops.length} picked up`}
                  </Text>
                  {unread.bundleIds.has(row.bundleId) && <NewMessageTag />}
                </Pressable>
              );
            }
            const so = row.so;
            const vendorInfo = so.vendors as unknown as { storefront_name: string } | null;
            const activeClaim = ((so.delivery_claims ?? []) as unknown as { driver_display_name: string | null }[])[0];
            return (
              <Pressable
                key={so.id}
                className="gap-1 rounded-lg bg-white/5 p-4"
                onPress={() => router.push({ pathname: "/(app)/deliveries/[id]", params: { id: so.id } })}
              >
                <Text className="font-semibold text-white">{vendorInfo?.storefront_name ?? "Unknown vendor"}</Text>
                <Text className="text-sm text-white/60">
                  {QUEUE_STATUS_LABELS[so.status] ?? so.status}
                  {activeClaim?.driver_display_name ? ` · ${activeClaim.driver_display_name} delivering` : ""}
                </Text>
                {unread.suborderIds.has(so.id) && <NewMessageTag />}
              </Pressable>
            );
          })
        ))}

      {tab === "history" &&
        (historyQuery.isLoading ? (
          <ActivityIndicator color="#D96A3E" className="mt-6" />
        ) : (historyQuery.data?.length ?? 0) === 0 && (bundleHistoryQuery.data?.length ?? 0) === 0 ? (
          <Text className="mt-6 text-white/60">No delivery history yet.</Text>
        ) : (
          [
            ...(bundleHistoryQuery.data ?? []).map((bc) => (
              <View key={`bundle-${bc.id}`} className="flex-row items-center justify-between gap-3 rounded-lg bg-white/5 p-4">
                <View className="flex-1">
                  <Text className="font-semibold text-white">Bundled delivery</Text>
                  <Text className="text-sm text-white/60">{bc.released_at ? "Released" : "Delivered"}</Text>
                </View>
                {bc.delivered_at && <Text className="font-semibold text-cotto-accent">{formatCents(bc.driver_payout_cents)}</Text>}
              </View>
            )),
            ...(historyQuery.data ?? []).map((so) => {
            const vendorInfo = so.vendors as unknown as { storefront_name: string } | null;
            // Filtered with !inner and a driver_vendor_id eq, so this array
            // always has at least one row here -- take the most relevant
            // (query orders by claimed_at desc at the top level, but PostgREST
            // doesn't guarantee embedded-array order matches; take the last
            // claim by claimed_at to be safe).
            const claims = (so.delivery_claims ?? []) as unknown as {
              claimed_at: string;
              delivered_at: string | null;
              released_at: string | null;
              driver_payout_cents: number;
            }[];
            const claim = [...claims].sort((a, b) => (a.claimed_at < b.claimed_at ? 1 : -1))[0];
            const outcome = claim?.released_at ? "Released" : claim?.delivered_at ? "Delivered" : so.status;
            return (
              <View key={so.id} className="flex-row items-center justify-between gap-3 rounded-lg bg-white/5 p-4">
                <View className="flex-1">
                  <Text className="font-semibold text-white">{vendorInfo?.storefront_name ?? "Unknown vendor"}</Text>
                  <Text className="text-sm text-white/60">{outcome}</Text>
                </View>
                {claim?.delivered_at && <Text className="font-semibold text-cotto-accent">{formatCents(claim.driver_payout_cents)}</Text>}
              </View>
            );
          }),
          ]
        ))}
    </ScrollView>
  );
}
