import { VENDOR_TYPE_LABELS, type VendorType } from "@cotto/shared";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ALL_ORIENTATIONS } from "../../lib/side-insets";
import type { FoodTypeOption } from "./food-type-filter";
import {
  setLocationLevel,
  type LocationFilter,
  type LocationOption,
  type LocationOptions,
  type RegionInfo,
} from "./location-filter";

/** Food types shown before "Show all" (the list can grow with custom tags). */
const FOOD_TYPES_COLLAPSED = 16;

interface Props {
  visible: boolean;
  onClose: () => void;
  onClearAll: () => void;
  /** Kitchens the current filters show, for the Done button. */
  resultCount: number | null;

  vendorTypes: readonly VendorType[];
  vendorType: VendorType | null;
  onVendorType: (type: VendorType | null) => void;

  foodTypeOptions: FoodTypeOption[];
  foodTypes: string[];
  onFoodTypes: (keys: string[]) => void;

  location: LocationFilter;
  locationOptions: LocationOptions;
  regions: RegionInfo[];
  onLocation: (filter: LocationFilter) => void;

  /** Distance chips show only when the phone's location is available (§50). */
  distanceAvailable: boolean;
  distanceOptions: readonly number[];
  radius: number | null;
  locating: boolean;
  onRadius: (miles: number | null) => void;
}

/** Every Browse filter in one bottom sheet, opened by "Edit Filters"
 * (HANDOFF.md §63 group 3). Filters apply as they're tapped. */
export function BrowseFiltersSheet(props: Props) {
  const insets = useSafeAreaInsets();
  const [showAllFoodTypes, setShowAllFoodTypes] = useState(false);
  const [foodSearch, setFoodSearch] = useState("");
  const { foodTypeOptions, foodTypes } = props;

  const pickLocation = (level: keyof LocationFilter, value: string | null) =>
    props.onLocation(setLocationLevel(props.location, level, value, props.regions));

  const toggleFoodType = (key: string) =>
    props.onFoodTypes(foodTypes.includes(key) ? foodTypes.filter((k) => k !== key) : [...foodTypes, key]);

  const query = foodSearch.trim().toLowerCase();
  const matchingFood = query ? foodTypeOptions.filter((o) => o.label.toLowerCase().includes(query)) : foodTypeOptions;
  // Picked types always stay visible, even when collapsed or searched out.
  const shownFood =
    showAllFoodTypes || query
      ? matchingFood
      : [
          ...matchingFood.slice(0, FOOD_TYPES_COLLAPSED),
          ...matchingFood.slice(FOOD_TYPES_COLLAPSED).filter((o) => foodTypes.includes(o.key)),
        ];
  const hiddenFood = matchingFood.length - shownFood.length;

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="slide"
      supportedOrientations={[...ALL_ORIENTATIONS]}
      onRequestClose={props.onClose}
    >
      <Pressable className="flex-1 bg-black/60" accessibilityLabel="Close filters" onPress={props.onClose} />
      <View
        className="max-h-[85%] rounded-t-2xl bg-cotto-dark"
        style={{ paddingBottom: insets.bottom + 12, paddingLeft: insets.left, paddingRight: insets.right }}
      >
        <View className="flex-row items-center justify-between border-b border-white/10 px-6 py-4">
          <Text className="text-lg font-bold text-white">Filters</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={props.onClearAll}>
            <Text className="text-white/70">Clear all</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ padding: 24, gap: 24 }} keyboardShouldPersistTaps="handled">
          <Group title="Vendor type">
            <Chip label="All" on={props.vendorType === null} onPress={() => props.onVendorType(null)} />
            {props.vendorTypes.map((type) => (
              <Chip
                key={type}
                label={VENDOR_TYPE_LABELS[type]}
                on={props.vendorType === type}
                onPress={() => props.onVendorType(props.vendorType === type ? null : type)}
              />
            ))}
          </Group>

          <View className="gap-2">
            <Text className="font-semibold text-white">Food type</Text>
            {foodTypeOptions.length === 0 ? (
              <Text className="text-sm text-white/50">Kitchens haven't added food types yet.</Text>
            ) : (
              <>
                {foodTypeOptions.length > FOOD_TYPES_COLLAPSED && (
                  <TextInput
                    className="rounded-lg bg-white/10 px-3 py-2 text-white"
                    placeholder="Find a food type"
                    placeholderTextColor="#9CA3AF"
                    value={foodSearch}
                    onChangeText={setFoodSearch}
                    autoCapitalize="none"
                  />
                )}
                <View className="flex-row flex-wrap gap-2">
                  <Chip label="Any" on={foodTypes.length === 0} onPress={() => props.onFoodTypes([])} />
                  {shownFood.map((o) => (
                    <Chip key={o.key} label={`${o.label} (${o.count})`} on={foodTypes.includes(o.key)} onPress={() => toggleFoodType(o.key)} />
                  ))}
                </View>
                {query && matchingFood.length === 0 && <Text className="text-sm text-white/50">No food types match.</Text>}
                {hiddenFood > 0 && (
                  <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowAllFoodTypes(true)}>
                    <Text className="text-cotto-accent">Show all {matchingFood.length}</Text>
                  </Pressable>
                )}
                {foodTypes.length > 1 && <Text className="text-xs text-white/50">Showing kitchens with any of these.</Text>}
              </>
            )}
          </View>

          <View className="gap-4">
            <Text className="font-semibold text-white">Location</Text>
            <Level title="State" allLabel="All states" options={props.locationOptions.states} selected={props.location.state} onPick={(v) => pickLocation("state", v)} />
            <Level title="Region" allLabel="All regions" options={props.locationOptions.regions} selected={props.location.regionId} onPick={(v) => pickLocation("regionId", v)} />
            <Level title="City" allLabel="All cities" options={props.locationOptions.cities} selected={props.location.city} onPick={(v) => pickLocation("city", v)} />
          </View>

          {props.distanceAvailable && (
            <Group title="Distance" trailing={props.locating ? <ActivityIndicator color="#D96A3E" /> : null}>
              {[null, ...props.distanceOptions].map((miles) => (
                <Chip
                  key={miles ?? "any"}
                  label={miles ? `Within ${miles} mi` : "Any distance"}
                  on={(props.radius ?? null) === miles}
                  disabled={props.locating}
                  onPress={() => props.onRadius(miles)}
                />
              ))}
            </Group>
          )}
        </ScrollView>

        <View className="border-t border-white/10 px-6 pt-3">
          <Pressable accessibilityRole="button" className="items-center rounded-lg bg-cotto-accent py-3" onPress={props.onClose}>
            <Text className="font-semibold text-white">
              {props.resultCount === null ? "Done" : `Show ${props.resultCount} ${props.resultCount === 1 ? "kitchen" : "kitchens"}`}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Group({ title, trailing, children }: { title: string; trailing?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <Text className="font-semibold text-white">{title}</Text>
        {trailing}
      </View>
      <View className="flex-row flex-wrap gap-2">{children}</View>
    </View>
  );
}

function Level({
  title,
  allLabel,
  options,
  selected,
  onPick,
}: {
  title: string;
  allLabel: string;
  options: LocationOption[];
  selected: string | null;
  onPick: (value: string | null) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="text-sm text-white/70">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        <Chip label={allLabel} on={selected === null} onPress={() => onPick(null)} />
        {options.map((o) => (
          <Chip key={o.value} label={`${o.label} (${o.count})`} on={selected === o.value} onPress={() => onPick(o.value)} />
        ))}
      </View>
      {options.length === 0 && <Text className="text-sm text-white/50">No kitchens listed here yet.</Text>}
    </View>
  );
}

function Chip({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`rounded-full border px-3 py-1.5 ${on ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
    >
      <Text className={on ? "text-cotto-accent" : "text-white/70"}>{label}</Text>
    </Pressable>
  );
}
