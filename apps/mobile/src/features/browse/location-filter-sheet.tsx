import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  NO_LOCATION_FILTER,
  setLocationLevel,
  type LocationFilter,
  type LocationOption,
  type LocationOptions,
  type RegionInfo,
} from "./location-filter";

interface Props {
  visible: boolean;
  filter: LocationFilter;
  options: LocationOptions;
  regions: RegionInfo[];
  onChange: (filter: LocationFilter) => void;
  onClose: () => void;
}

/** Bottom sheet with State, Region and City choices (HANDOFF.md §61 group D). */
export function LocationFilterSheet({ visible, filter, options, regions, onChange, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const pick = (level: keyof LocationFilter, value: string | null) => onChange(setLocationLevel(filter, level, value, regions));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/60" accessibilityLabel="Close location filter" onPress={onClose} />
      <View className="max-h-[75%] rounded-t-2xl bg-cotto-dark" style={{ paddingBottom: insets.bottom + 16 }}>
        <View className="flex-row items-center justify-between border-b border-white/10 px-6 py-4">
          <Text className="text-lg font-bold text-white">Location</Text>
          <View className="flex-row gap-4">
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onChange(NO_LOCATION_FILTER)}>
              <Text className="text-white/70">Clear</Text>
            </Pressable>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose}>
              <Text className="font-semibold text-cotto-accent">Done</Text>
            </Pressable>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
          <Level title="State" allLabel="All states" options={options.states} selected={filter.state} onPick={(v) => pick("state", v)} />
          <Level
            title="Region"
            allLabel="All regions"
            options={options.regions}
            selected={filter.regionId}
            onPick={(v) => pick("regionId", v)}
          />
          <Level title="City" allLabel="All cities" options={options.cities} selected={filter.city} onPick={(v) => pick("city", v)} />
        </ScrollView>
      </View>
    </Modal>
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
      <Text className="font-semibold text-white">{title}</Text>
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

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={`rounded-full border px-3 py-1.5 ${on ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
    >
      <Text className={on ? "text-cotto-accent" : "text-white/70"}>{label}</Text>
    </Pressable>
  );
}
