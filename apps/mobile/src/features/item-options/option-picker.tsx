import {
  OPTION_LEVELS,
  OPTION_LEVEL_LABELS,
  SPECIAL_INSTRUCTIONS_MAX,
  groupRuleText,
  type MenuOptionGroup,
  type OptionLevel,
  type OptionPick,
} from "@cotto/shared";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

// Customer's choices on a dish (HANDOFF.md §63 group 5). Required groups
// start open; optional ones start folded, showing what's picked.

interface Props {
  groups: MenuOptionGroup[];
  picks: Record<string, OptionPick[]>;
  onChange: (picks: Record<string, OptionPick[]>) => void;
  allowNote: boolean;
  note: string;
  onNoteChange: (note: string) => void;
}

const upcharge = (cents: number) => (cents > 0 ? `+$${(cents / 100).toFixed(2)}` : "");

export function OptionPicker({ groups, picks, onChange, allowNote, note, onNoteChange }: Props) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(groups.filter((g) => g.min >= 1).map((g) => g.id)));

  function toggleOpen(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function setGroup(id: string, list: OptionPick[]) {
    onChange({ ...picks, [id]: list });
  }

  return (
    <View className="gap-3">
      {groups.map((g) => {
        const list = picks[g.id] ?? [];
        const open = openIds.has(g.id);
        const pickedNames = g.options
          .filter((o) => list.some((p) => p.option_id === o.id && p.level !== "none"))
          .map((o) => {
            const level = list.find((p) => p.option_id === o.id)?.level;
            return g.amounts && level && level !== "regular" ? `${o.name} (${OPTION_LEVEL_LABELS[level]})` : o.name;
          });
        return (
          <View key={g.id} className="rounded-lg bg-white/5">
            <Pressable
              className="flex-row items-center justify-between gap-2 p-3"
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => toggleOpen(g.id)}
            >
              <View className="shrink">
                <Text className="font-semibold text-white">{g.name}</Text>
                <Text className="text-xs text-white/50" numberOfLines={open ? undefined : 1}>
                  {open || pickedNames.length === 0 ? groupRuleText(g) : pickedNames.join(", ")}
                </Text>
              </View>
              <Text className="text-white/60">{open ? "▲" : "▼"}</Text>
            </Pressable>

            {open && (
              <View className="gap-1 px-3 pb-3">
                {g.amounts
                  ? g.options.map((o) => {
                      const current: OptionLevel = list.find((p) => p.option_id === o.id)?.level ?? "none";
                      const selectedCount = list.filter((p) => p.level !== "none").length;
                      return (
                        <View key={o.id} className="gap-1 py-1">
                          <Text className="text-white/90">
                            {o.name} <Text className="text-white/50">{upcharge(o.price_cents)}</Text>
                          </Text>
                          <View className="flex-row gap-1">
                            {OPTION_LEVELS.map((level) => {
                              const selected = current === level;
                              // Can't add another past the group's limit.
                              const blocked = level !== "none" && current === "none" && g.max !== null && selectedCount >= g.max;
                              return (
                                <Pressable
                                  key={level}
                                  disabled={blocked}
                                  className={`flex-1 items-center rounded-md border py-1.5 ${
                                    selected ? "border-cotto-accent bg-cotto-accent/20" : "border-white/15"
                                  } ${blocked ? "opacity-40" : ""}`}
                                  accessibilityRole="radio"
                                  accessibilityState={{ selected, disabled: blocked }}
                                  accessibilityLabel={`${o.name}: ${OPTION_LEVEL_LABELS[level]}`}
                                  onPress={() => {
                                    const others = list.filter((p) => p.option_id !== o.id);
                                    const keepNone = level === "none" && o.is_default;
                                    setGroup(g.id, level === "none" && !keepNone ? others : [...others, { option_id: o.id, level }]);
                                  }}
                                >
                                  <Text className={selected ? "text-xs text-cotto-accent" : "text-xs text-white/70"}>
                                    {OPTION_LEVEL_LABELS[level]}
                                    {level === "extra" && (o.extra_price_cents ?? 0) > 0 ? ` ${upcharge(o.extra_price_cents!)}` : ""}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })
                  : g.options.map((o) => {
                      const selected = list.some((p) => p.option_id === o.id);
                      const single = g.max === 1;
                      const blocked = !selected && !single && g.max !== null && list.length >= g.max;
                      return (
                        <Pressable
                          key={o.id}
                          disabled={blocked}
                          className={`flex-row items-center justify-between rounded-md px-2 py-2 ${selected ? "bg-cotto-accent/15" : ""} ${
                            blocked ? "opacity-40" : ""
                          }`}
                          accessibilityRole={single ? "radio" : "checkbox"}
                          accessibilityState={{ checked: selected, disabled: blocked }}
                          onPress={() => {
                            if (selected) {
                              // A pick-one required group always keeps one.
                              if (single && g.min >= 1) return;
                              setGroup(g.id, list.filter((p) => p.option_id !== o.id));
                            } else {
                              setGroup(g.id, single ? [{ option_id: o.id }] : [...list, { option_id: o.id }]);
                            }
                          }}
                        >
                          <View className="shrink flex-row items-center gap-2">
                            <Text className={selected ? "text-cotto-accent" : "text-white/40"}>
                              {single ? (selected ? "◉" : "○") : selected ? "☑" : "☐"}
                            </Text>
                            <Text className="shrink text-white/90">{o.name}</Text>
                          </View>
                          <Text className="text-white/50">{upcharge(o.price_cents)}</Text>
                        </Pressable>
                      );
                    })}
              </View>
            )}
          </View>
        );
      })}

      {allowNote && (
        <View className="gap-1">
          <Text className="font-semibold text-white/80">Special instructions</Text>
          <TextInput
            className="rounded-md bg-white/10 px-3 py-2 text-white"
            placeholder="e.g. cut in half (optional)"
            placeholderTextColor="#9CA3AF"
            maxLength={SPECIAL_INSTRUCTIONS_MAX}
            multiline
            value={note}
            onChangeText={onNoteChange}
          />
          <Text className="text-right text-xs text-white/40">
            {note.length}/{SPECIAL_INSTRUCTIONS_MAX}
          </Text>
        </View>
      )}
    </View>
  );
}
