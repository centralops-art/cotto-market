import { generateDeliveryWindows, type WeekHours } from "@cotto/shared";
import { Pressable, ScrollView, Text, View } from "react-native";
import { addDaysYMD, DAY_LABELS, formatClock, todayYMD, zoneNote } from "./time";

export interface DeliveryTimeUI {
  when: "asap" | "scheduled";
  dayOffset: number;
  window: Date | null;
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      className={`rounded-full border px-3 py-1.5 ${selected ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
      onPress={onPress}
    >
      <Text className={selected ? "text-cotto-accent" : "text-white/70"}>{label}</Text>
    </Pressable>
  );
}

/**
 * Delivery time (HANDOFF.md §40): ASAP by default, or a 15-minute time at
 * least 30 minutes out while the kitchen is open. A bundled order must have a
 * time (`asapAllowed` false). Times are in the kitchen's `timeZone` (§54 B).
 */
export function DeliveryTimePicker({
  hours,
  value,
  onChange,
  asapAllowed,
  timeZone,
}: {
  hours: WeekHours;
  timeZone?: string | null;
  value: DeliveryTimeUI;
  onChange: (patch: Partial<DeliveryTimeUI>) => void;
  asapAllowed: boolean;
}) {
  const scheduled = value.when === "scheduled" || !asapAllowed;
  const windows = scheduled ? generateDeliveryWindows([hours], addDaysYMD(todayYMD(timeZone), value.dayOffset), undefined, undefined, timeZone ?? undefined)
    : [];
  const note = zoneNote(timeZone);

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-2">
        {asapAllowed && <Chip label="ASAP" selected={!scheduled} onPress={() => onChange({ when: "asap", window: null })} />}
        {asapAllowed && <Chip label="Schedule" selected={scheduled} onPress={() => onChange({ when: "scheduled" })} />}
        {scheduled &&
          DAY_LABELS.map((label, i) => (
            <Chip key={label} label={label} selected={value.dayOffset === i} onPress={() => onChange({ dayOffset: i, window: null })} />
          ))}
      </View>
      {scheduled &&
        (windows.length === 0 ? (
          <Text className="text-sm text-white/50">No delivery times left that day.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {windows.map((w) => (
              <Chip
                key={w.toISOString()}
                label={formatClock(w, timeZone)}
                selected={value.window?.getTime() === w.getTime()}
                onPress={() => onChange({ window: w })}
              />
            ))}
          </ScrollView>
        ))}
      {scheduled && (
        <Text className="text-xs text-white/40">
          The time the kitchen has your food ready for the driver.{note ? ` ${note}` : ""}
        </Text>
      )}
    </View>
  );
}
