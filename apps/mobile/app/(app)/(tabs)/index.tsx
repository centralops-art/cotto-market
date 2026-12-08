import { VENDOR_TYPE_LABELS, type VendorType } from "@cotto/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { CottageFoodDisclaimerModal, useCottageFoodDisclaimer } from "../../../src/components/cottage-food-disclaimer-modal";
import { CottoLogo } from "../../../src/components/cotto-logo";
import { FoodTagChips } from "../../../src/components/food-tag-chips";
import { supabase } from "../../../src/lib/supabase";
import { BROWSE_VENDOR_COLUMNS } from "../../../src/lib/vendor-columns";
import { useDistanceLocation } from "../../../src/features/browse/use-distance-location";
import {
  NO_LOCATION_FILTER,
  buildLocationOptions,
  describeLocation,
  matchesLocation,
  placeLabel,
  type LocationFilter,
  type RegionInfo,
} from "../../../src/features/browse/location-filter";
import { BrowseFiltersSheet } from "../../../src/features/browse/browse-filters-sheet";
import { buildFoodTypeOptions, matchesFoodTypes } from "../../../src/features/browse/food-type-filter";

const DISTANCE_OPTIONS = [5, 10, 25] as const;
type DistanceMiles = (typeof DISTANCE_OPTIONS)[number];

// Browse's own filter-pill order -- Food Truck first after All, per the
// founder. Distinct from VENDOR_TYPES (vendor onboarding's type-selection
// order), which this doesn't affect.
const BROWSE_FILTER_ORDER: VendorType[] = ["food_truck", "home_cook", "farmers_market", "pop_up"];

// Cream card palette, option A (§63 group 3): awning cream card, dark brown
// name, brown italic tagline, a darker cream city chip, red food-tag chips.
const CITY_CHIP_BG = "#E8D2A8";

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
  const [location, setLocation] = useState<LocationFilter>(NO_LOCATION_FILTER);
  // Picked food types (tag keys, any of them matches; §63 group 3).
  const [foodTypes, setFoodTypes] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Location choices come from every active kitchen, not just the current
  // search, so a choice never disappears while typing (§61 group D).
  const locationsQuery = useQuery({
    queryKey: ["browse_locations"],
    queryFn: async () => {
      const [vendorsRes, regionsRes] = await Promise.all([
        supabase.from("vendors").select("id, region_id, city, state, food_tags").eq("status", "active"),
        supabase.from("regions").select("id, name, state"),
      ]);
      if (vendorsRes.error) throw vendorsRes.error;
      if (regionsRes.error) throw regionsRes.error;
      return { vendors: vendorsRes.data ?? [], regions: (regionsRes.data ?? []) as RegionInfo[] };
    },
  });
  const regions = locationsQuery.data?.regions ?? [];
  const locationOptions = useMemo(
    () => buildLocationOptions(locationsQuery.data?.vendors ?? [], locationsQuery.data?.regions ?? [], location),
    [locationsQuery.data, location]
  );
  const locationOn = location.state !== null || location.regionId !== null || location.city !== null;
  const foodTypeOptions = useMemo(() => buildFoodTypeOptions(locationsQuery.data?.vendors ?? []), [locationsQuery.data]);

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
      let vendorRows = supabase.from("vendors").select(BROWSE_VENDOR_COLUMNS).eq("status", "active");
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

      let extraRows = supabase.from("vendors").select(BROWSE_VENDOR_COLUMNS).eq("status", "active").in("id", extraIds);
      if (vendorType) extraRows = extraRows.contains("vendor_types", [vendorType]);
      const { data: extraVendors, error: extraError } = await extraRows;
      if (extraError) throw extraError;

      return [...(directMatches ?? []), ...(extraVendors ?? [])];
    }
  }

  const shownVendors = (vendorsQuery.data ?? []).filter((v) => matchesLocation(v, location) && matchesFoodTypes(v, foodTypes));

  async function pickRadius(miles: DistanceMiles | null) {
    if (miles === null || miles === radius) return setRadius(null);
    if (await distance.locate()) setRadius(miles);
  }

  // What's on, as removable chips under the search bar (§63 group 3).
  const foodTypeLabel = (key: string) => foodTypeOptions.find((o) => o.key === key)?.label ?? key;
  const activeFilters: { key: string; label: string; onRemove: () => void }[] = [
    ...(vendorType ? [{ key: "type", label: VENDOR_TYPE_LABELS[vendorType], onRemove: () => setVendorType(null) }] : []),
    ...foodTypes.map((k) => ({ key: `food-${k}`, label: foodTypeLabel(k), onRemove: () => setFoodTypes((prev) => prev.filter((x) => x !== k)) })),
    ...(locationOn ? [{ key: "location", label: describeLocation(location, locationOptions, regions), onRemove: () => setLocation(NO_LOCATION_FILTER) }] : []),
    ...(activeRadius ? [{ key: "distance", label: `Within ${activeRadius} mi`, onRemove: () => setRadius(null) }] : []),
  ];

  function clearAllFilters() {
    setVendorType(null);
    setFoodTypes([]);
    setLocation(NO_LOCATION_FILTER);
    setRadius(null);
  }

  const anyFilteredOut = activeFilters.length > 0 && (vendorsQuery.data?.length ?? 0) > 0;

  return (
    <View className="flex-1 bg-cotto-dark">
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 64, gap: 16 }} keyboardShouldPersistTaps="handled">
        <CottoLogo width={150} accessibilityRole="header" />

        <TextInput
          className="rounded-lg bg-white/10 px-4 py-3 text-white"
          placeholder="Search vendor, dish, ingredient"
          placeholderTextColor="#9CA3AF"
          value={queryText}
          onChangeText={setQueryText}
          autoCapitalize="none"
        />

        {/* All filters live in one sheet to save space (§63 group 3). */}
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={activeFilters.length ? `Edit Filters, ${activeFilters.length} on` : "Edit Filters"}
            onPress={() => setFiltersOpen(true)}
            className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
              activeFilters.length ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"
            }`}
          >
            <Text className={activeFilters.length ? "font-semibold text-cotto-accent" : "text-white/80"}>
              Edit Filters{activeFilters.length ? ` (${activeFilters.length})` : ""}
            </Text>
          </Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: "center" }}>
            {activeFilters.map((f) => (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityLabel={`Remove filter ${f.label}`}
                onPress={f.onRemove}
                className="flex-row items-center gap-1 rounded-full bg-white/10 px-2.5 py-1"
              >
                <Text className="text-sm text-white/80">{f.label}</Text>
                <Text className="text-sm text-white/60">✕</Text>
              </Pressable>
            ))}
            {activeFilters.length > 1 && (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={clearAllFilters} className="px-1">
                <Text className="text-sm text-white/60">Clear all</Text>
              </Pressable>
            )}
          </ScrollView>
        </View>

        {vendorsQuery.isLoading ? (
          <ActivityIndicator color="#D96A3E" />
        ) : shownVendors.length === 0 ? (
          <Text className="mt-8 text-center text-white/60">
            {anyFilteredOut ? "No kitchens match these filters. Try removing one." : "No vendors match yet. Try a different search."}
          </Text>
        ) : (
          <View className="gap-4">
            {shownVendors.map((vendor) => (
              // Option A, cream cards (founder 2026-12-07): the card stands
              // out from the dark background, so photo and name read as one.
              <Pressable
                key={vendor.id}
                className="overflow-hidden rounded-xl bg-awning-cream"
                accessibilityRole="button"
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
                <View className="gap-1.5 p-3">
                  <Text className="text-lg font-semibold text-cotto-dark">{vendor.storefront_name}</Text>
                  {vendor.tagline && <Text className="text-sm italic text-awning-brown">{vendor.tagline}</Text>}
                  <View className="flex-row flex-wrap gap-1.5">
                    {placeLabel(vendor.city, vendor.state) && (
                      <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: CITY_CHIP_BG }}>
                        <Text className="text-xs text-awning-brown">{placeLabel(vendor.city, vendor.state)}</Text>
                      </View>
                    )}
                  </View>
                  <FoodTagChips tags={vendor.food_tags} max={5} backgroundColor="#8B1A1A" textColor="#F5E6C8" />
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      <CottageFoodDisclaimerModal visible={cottageFoodDisclaimer.visible} onDismiss={cottageFoodDisclaimer.dismiss} />
      <BrowseFiltersSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        onClearAll={clearAllFilters}
        resultCount={vendorsQuery.isLoading ? null : shownVendors.length}
        vendorTypes={BROWSE_FILTER_ORDER}
        vendorType={vendorType}
        onVendorType={setVendorType}
        foodTypeOptions={foodTypeOptions}
        foodTypes={foodTypes}
        onFoodTypes={setFoodTypes}
        location={location}
        locationOptions={locationOptions}
        regions={regions}
        onLocation={setLocation}
        distanceAvailable={distance.availability === "available"}
        distanceOptions={DISTANCE_OPTIONS}
        radius={activeRadius}
        locating={distance.locating}
        onRadius={(miles) => void pickRadius(miles as DistanceMiles | null)}
      />
    </View>
  );
}
