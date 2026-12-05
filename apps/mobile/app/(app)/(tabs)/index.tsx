import { VENDOR_TYPE_LABELS, type VendorType } from "@cotto/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { CottageFoodDisclaimerModal, useCottageFoodDisclaimer } from "../../../src/components/cottage-food-disclaimer-modal";
import { COTTO_LOGO, COTTO_LOGO_ASPECT_RATIO } from "../../../src/lib/logo";
import { supabase } from "../../../src/lib/supabase";
import { PUBLIC_VENDOR_COLUMNS } from "../../../src/lib/vendor-columns";
import { useDistanceLocation } from "../../../src/features/browse/use-distance-location";

const DISTANCE_OPTIONS = [5, 10, 25] as const;
type DistanceMiles = (typeof DISTANCE_OPTIONS)[number];

// Browse's own filter-pill order -- Food Truck first after All, per the
// founder. Distinct from VENDOR_TYPES (vendor onboarding's type-selection
// order), which this doesn't affect.
const BROWSE_FILTER_ORDER: VendorType[] = ["food_truck", "home_cook", "farmers_market", "pop_up"];

export default function Browse() {
  const router = useRouter();
  const [queryText, setQueryText] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [vendorType, setVendorType] = useState<VendorType | null>(null);
  const cottageFoodDisclaimer = useCottageFoodDisclaimer();
  const distance = useDistanceLocation();
  const [radius, setRadius] = useState<DistanceMiles | null>(null);
  // Location turned off (or refused): no filter, show everyone (§50).
  const activeRadius = distance.availability === "available" && distance.coords ? radius : null;

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(queryText.trim()), 300);
    return () => clearTimeout(timeout);
  }, [queryText]);

  useEffect(() => {
    if (vendorType === "home_cook") cottageFoodDisclaimer.showIfUnseen();
  }, [vendorType]);

  const vendorsQuery = useQuery({
    queryKey: ["browse_vendors", debouncedQuery, vendorType, activeRadius, distance.coords],
    queryFn: async () => {
      const vendors = await loadVendors();
      if (!activeRadius || !distance.coords) return vendors;
      // Server-side: kitchen locations are private, so only matching ids come back.
      const { data: nearby, error: nearbyError } = await supabase.rpc("vendors_within_miles", {
        p_lat: distance.coords.lat,
        p_lng: distance.coords.lng,
        p_miles: activeRadius,
      });
      if (nearbyError) throw nearbyError;
      const nearbyIds = new Set((nearby ?? []).map((row) => row.vendor_id));
      return vendors.filter((v) => nearbyIds.has(v.id));
    },
  });

  async function loadVendors() {
    {
      // Block kept from the original queryFn (search + item matches).
      let vendorRows = supabase.from("vendors").select(PUBLIC_VENDOR_COLUMNS).eq("status", "active");
      if (vendorType) vendorRows = vendorRows.contains("vendor_types", [vendorType]);
      if (debouncedQuery) vendorRows = vendorRows.textSearch("search_tsv", debouncedQuery, { type: "websearch" });

      const { data: directMatches, error: directError } = await vendorRows;
      if (directError) throw directError;

      if (!debouncedQuery) return directMatches ?? [];

      // Also surface vendors whose menu items match the search term, even if
      // the vendor's own name/tagline don't (spec 3.4: search across vendor
      // names, item names, and ingredients).
      const { data: itemMatches, error: itemError } = await supabase
        .from("menu_items")
        .select("vendor_id")
        .eq("is_available", true)
        .is("deleted_at", null)
        .textSearch("search_tsv", debouncedQuery, { type: "websearch" });
      if (itemError) throw itemError;

      const directIds = new Set((directMatches ?? []).map((v) => v.id));
      const extraIds = [...new Set((itemMatches ?? []).map((m) => m.vendor_id))].filter((id) => !directIds.has(id));
      if (extraIds.length === 0) return directMatches ?? [];

      let extraRows = supabase.from("vendors").select(PUBLIC_VENDOR_COLUMNS).eq("status", "active").in("id", extraIds);
      if (vendorType) extraRows = extraRows.contains("vendor_types", [vendorType]);
      const { data: extraVendors, error: extraError } = await extraRows;
      if (extraError) throw extraError;

      return [...(directMatches ?? []), ...(extraVendors ?? [])];
    }
  }

  async function pickRadius(miles: DistanceMiles | null) {
    if (miles === null || miles === radius) return setRadius(null);
    if (await distance.locate()) setRadius(miles);
  }

  return (
    <View className="flex-1 bg-cotto-dark">
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 64, gap: 16 }}>
        <Image
          source={COTTO_LOGO}
          accessibilityRole="header"
          accessibilityLabel="Cotto"
          resizeMode="contain"
          style={{ alignSelf: "center", width: 150, aspectRatio: COTTO_LOGO_ASPECT_RATIO }}
        />

        <TextInput
          className="rounded-lg bg-white/10 px-4 py-3 text-white"
          placeholder="Search vendor, dish, ingredient"
          placeholderTextColor="#9CA3AF"
          value={queryText}
          onChangeText={setQueryText}
          autoCapitalize="none"
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Pressable
            onPress={() => setVendorType(null)}
            className={`rounded-full border px-3 py-1.5 ${vendorType === null ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
          >
            <Text className={vendorType === null ? "text-cotto-accent" : "text-white/70"}>All</Text>
          </Pressable>
          {BROWSE_FILTER_ORDER.map((type) => (
            <Pressable
              key={type}
              onPress={() => setVendorType(vendorType === type ? null : type)}
              className={`rounded-full border px-3 py-1.5 ${vendorType === type ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
            >
              <Text className={vendorType === type ? "text-cotto-accent" : "text-white/70"}>{VENDOR_TYPE_LABELS[type]}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Distance filter: only for customers with location on (§50). */}
        {distance.availability === "available" && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, alignItems: "center" }}>
            {([null, ...DISTANCE_OPTIONS] as const).map((miles) => {
              const on = (activeRadius ?? null) === miles;
              return (
                <Pressable
                  key={miles ?? "any"}
                  disabled={distance.locating}
                  onPress={() => pickRadius(miles)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  className={`rounded-full border px-3 py-1.5 ${on ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
                >
                  <Text className={on ? "text-cotto-accent" : "text-white/70"}>{miles ? `Within ${miles} mi` : "Any distance"}</Text>
                </Pressable>
              );
            })}
            {distance.locating && <ActivityIndicator color="#D96A3E" />}
          </ScrollView>
        )}

        {vendorsQuery.isLoading ? (
          <ActivityIndicator color="#D96A3E" />
        ) : vendorsQuery.data?.length === 0 ? (
          <Text className="mt-8 text-center text-white/60">No vendors match yet. Try a different search.</Text>
        ) : (
          <View className="gap-3">
            {vendorsQuery.data?.map((vendor) => (
              <Pressable
                key={vendor.id}
                className="overflow-hidden rounded-lg bg-white/5"
                onPress={() =>
                  router.push(
                    debouncedQuery
                      ? { pathname: "/(app)/vendor-profile/[id]", params: { id: vendor.id, q: debouncedQuery } }
                      : `/(app)/vendor-profile/${vendor.id}`
                  )
                }
              >
                {vendor.header_image_url && (
                  <Image source={{ uri: vendor.header_image_url }} className="h-32 w-full" resizeMode="cover" />
                )}
                <View className="gap-1 p-3">
                  <Text className="text-lg font-semibold text-white">{vendor.storefront_name}</Text>
                  {vendor.tagline && <Text className="text-sm text-white/60">{vendor.tagline}</Text>}
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      <CottageFoodDisclaimerModal visible={cottageFoodDisclaimer.visible} onDismiss={cottageFoodDisclaimer.dismiss} />
    </View>
  );
}
