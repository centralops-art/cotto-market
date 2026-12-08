import {
  MAX_OPTION_GROUPS,
  MAX_OPTIONS_PER_GROUP,
  OPTION_NAME_MAX,
  OPTION_TEMPLATES,
  OPTION_TEMPLATE_CATEGORIES,
  SPECIAL_INSTRUCTIONS_MAX,
  groupFromTemplate,
  groupRuleText,
  newOptionId,
  type MenuOption,
  type MenuOptionGroup,
} from "@cotto/shared";
import { useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";

// Kitchen's editor for a dish's choices (HANDOFF.md §63 group 5). Everything
// folds away: the section, each group, and the template picker, so a dish
// with many choices doesn't take over the screen (founder's ask).

interface Props {
  groups: MenuOptionGroup[];
  onChange: (groups: MenuOptionGroup[]) => void;
  allowNote: boolean;
  onAllowNoteChange: (v: boolean) => void;
}

export function OptionsEditor({ groups, onChange, allowNote, onAllowNoteChange }: Props) {
  const [open, setOpen] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const summary = groups.length === 0 ? "None yet" : groups.map((g) => g.name.trim() || "Untitled").join(", ");

  function updateGroup(id: string, patch: Partial<MenuOptionGroup>) {
    onChange(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function addGroup(g: MenuOptionGroup) {
    onChange([...groups, g]);
    setOpenGroupId(g.id);
    setPicking(false);
  }

  function moveGroup(index: number, delta: number) {
    const next = [...groups];
    const [g] = next.splice(index, 1);
    next.splice(index + delta, 0, g!);
    onChange(next);
  }

  return (
    <View className="gap-2 rounded-lg border border-white/10 p-3">
      <Pressable
        className="flex-row items-center justify-between"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
      >
        <View className="shrink">
          <Text className="font-semibold text-white">Choices & extras</Text>
          <Text className="text-xs text-white/50" numberOfLines={1}>
            {summary}
          </Text>
        </View>
        <Text className="text-white/60">{open ? "▲" : "▼"}</Text>
      </Pressable>

      {open && (
        <View className="gap-2">
          <Text className="text-xs text-white/50">
            Sizes, sides, sauces and add-ons. Each choice can be free or cost extra.
          </Text>

          {groups.map((g, index) => (
            <GroupEditor
              key={g.id}
              group={g}
              open={openGroupId === g.id}
              onToggle={() => setOpenGroupId((id) => (id === g.id ? null : g.id))}
              onChange={(patch) => updateGroup(g.id, patch)}
              onRemove={() => onChange(groups.filter((x) => x.id !== g.id))}
              onMoveUp={index > 0 ? () => moveGroup(index, -1) : undefined}
              onMoveDown={index < groups.length - 1 ? () => moveGroup(index, 1) : undefined}
            />
          ))}

          {groups.length < MAX_OPTION_GROUPS &&
            (picking ? (
              <TemplatePicker
                onPick={(g) => addGroup(g)}
                onCancel={() => setPicking(false)}
              />
            ) : (
              <Pressable className="items-center rounded-md border border-dashed border-white/30 py-2" onPress={() => setPicking(true)}>
                <Text className="text-cotto-accent">+ Add a group of choices</Text>
              </Pressable>
            ))}

          <View className="flex-row items-center justify-between gap-3 pt-1">
            <Text className="shrink text-sm text-white/80">
              Let customers add special instructions ({SPECIAL_INSTRUCTIONS_MAX} characters)
            </Text>
            <Switch value={allowNote} onValueChange={onAllowNoteChange} />
          </View>
        </View>
      )}
    </View>
  );
}

function TemplatePicker({ onPick, onCancel }: { onPick: (g: MenuOptionGroup) => void; onCancel: () => void }) {
  return (
    <View className="gap-2 rounded-md bg-white/5 p-3">
      <Text className="text-sm font-semibold text-white">Start from a template</Text>
      {OPTION_TEMPLATE_CATEGORIES.map((cat) => (
        <View key={cat} className="gap-1">
          <Text className="text-xs uppercase text-white/50">{cat}</Text>
          <View className="flex-row flex-wrap gap-2">
            {OPTION_TEMPLATES.filter((t) => t.category === cat).map((t) => (
              <Pressable key={t.key} className="rounded-full border border-white/20 px-3 py-1" onPress={() => onPick(groupFromTemplate(t))}>
                <Text className="text-sm text-white/80">{t.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <View className="flex-row gap-2 pt-1">
        <Pressable
          className="flex-1 items-center rounded-md bg-white/10 py-2"
          onPress={() =>
            onPick({ id: newOptionId(), name: "", amounts: false, min: 0, max: null, options: [{ id: newOptionId(), name: "", price_cents: 0 }] })
          }
        >
          <Text className="text-white">Blank group</Text>
        </Pressable>
        <Pressable className="flex-1 items-center rounded-md border border-white/20 py-2" onPress={onCancel}>
          <Text className="text-white/70">Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

interface GroupEditorProps {
  group: MenuOptionGroup;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<MenuOptionGroup>) => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

function GroupEditor({ group: g, open, onToggle, onChange, onRemove, onMoveUp, onMoveDown }: GroupEditorProps) {
  const required = g.min >= 1;

  function updateOption(id: string, patch: Partial<MenuOption>) {
    onChange({ options: g.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  }

  function toggleDefault(o: MenuOption) {
    const turningOn = !o.is_default;
    onChange({
      options: g.options.map((x) => {
        if (x.id === o.id) return { ...x, is_default: turningOn };
        // Pick-one groups: one default at most.
        if (turningOn && g.max === 1) return { ...x, is_default: false };
        return x;
      }),
    });
  }

  function setMax(max: number | null) {
    const capped = max === null ? null : Math.max(1, Math.min(max, g.options.length));
    onChange({ max: capped, min: Math.min(g.min, capped ?? g.min) });
  }

  return (
    <View className="rounded-md bg-white/5">
      <Pressable className="flex-row items-center justify-between gap-2 p-3" accessibilityState={{ expanded: open }} onPress={onToggle}>
        <View className="shrink">
          <Text className="text-white" numberOfLines={1}>
            {g.name.trim() || "Untitled group"}
          </Text>
          <Text className="text-xs text-white/50">
            {groupRuleText(g)} · {g.options.length} choice{g.options.length === 1 ? "" : "s"}
            {g.amounts ? " · amounts" : ""}
          </Text>
        </View>
        <Text className="text-white/60">{open ? "▲" : "▼"}</Text>
      </Pressable>

      {open && (
        <View className="gap-3 px-3 pb-3">
          <TextInput
            className="rounded-md bg-white/10 px-3 py-2 text-white"
            placeholder="Group name (e.g. Size)"
            placeholderTextColor="#9CA3AF"
            maxLength={OPTION_NAME_MAX}
            value={g.name}
            onChangeText={(name) => onChange({ name })}
          />

          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-white/80">Required</Text>
            <Switch value={required} onValueChange={(v) => onChange({ min: v ? 1 : 0 })} />
          </View>

          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-white/80">Most a customer can pick</Text>
            <View className="flex-row items-center gap-3">
              <Pressable
                className="h-8 w-8 items-center justify-center rounded-full bg-white/10"
                onPress={() => setMax(g.max === null ? g.options.length : g.max - 1)}
                accessibilityLabel="Fewer picks"
              >
                <Text className="text-white">-</Text>
              </Pressable>
              <Text className="w-10 text-center text-white">{g.max === null ? "Any" : g.max}</Text>
              <Pressable
                className="h-8 w-8 items-center justify-center rounded-full bg-white/10"
                onPress={() => setMax(g.max === null || g.max >= g.options.length ? null : g.max + 1)}
                accessibilityLabel="More picks"
              >
                <Text className="text-white">+</Text>
              </Pressable>
            </View>
          </View>

          <View className="flex-row items-center justify-between gap-3">
            <Text className="shrink text-sm text-white/80">Amounts (None, Lite, Regular, Extra)</Text>
            <Switch
              value={g.amounts}
              onValueChange={(amounts) =>
                onChange({ amounts, options: amounts ? g.options : g.options.map(({ extra_price_cents: _, ...o }) => o) })
              }
            />
          </View>

          <View className="gap-2">
            <Text className="text-xs text-white/50">
              Choices · ★ = picked to start{g.amounts ? " · Extra = added cost for an Extra amount" : ""}
            </Text>
            {g.options.map((o) => (
              <View key={o.id} className="gap-1">
                <View className="flex-row items-center gap-2">
                  <Pressable onPress={() => toggleDefault(o)} accessibilityLabel={o.is_default ? "Picked to start" : "Not picked to start"}>
                    <Text className={o.is_default ? "text-lg text-cotto-accent" : "text-lg text-white/30"}>★</Text>
                  </Pressable>
                  <TextInput
                    className="flex-1 rounded-md bg-white/10 px-2 py-1.5 text-white"
                    placeholder="Choice"
                    placeholderTextColor="#9CA3AF"
                    maxLength={OPTION_NAME_MAX}
                    value={o.name}
                    onChangeText={(name) => updateOption(o.id, { name })}
                  />
                  <MoneyInput cents={o.price_cents} onChange={(price_cents) => updateOption(o.id, { price_cents })} label="+$" />
                  <Pressable
                    disabled={g.options.length <= 1}
                    onPress={() => onChange({ options: g.options.filter((x) => x.id !== o.id) })}
                    accessibilityLabel={`Remove ${o.name}`}
                  >
                    <Text className={g.options.length <= 1 ? "text-white/20" : "text-red-400"}>✕</Text>
                  </Pressable>
                </View>
                {g.amounts && (
                  <View className="flex-row items-center justify-end gap-2 pr-6">
                    <Text className="text-xs text-white/50">Extra</Text>
                    <MoneyInput
                      cents={o.extra_price_cents ?? 0}
                      onChange={(extra_price_cents) => updateOption(o.id, { extra_price_cents })}
                      label="+$"
                    />
                  </View>
                )}
              </View>
            ))}
            {g.options.length < MAX_OPTIONS_PER_GROUP && (
              <Pressable onPress={() => onChange({ options: [...g.options, { id: newOptionId(), name: "", price_cents: 0 }] })}>
                <Text className="text-cotto-accent">+ Add choice</Text>
              </Pressable>
            )}
          </View>

          <View className="flex-row gap-2">
            {onMoveUp && (
              <Pressable className="rounded-md bg-white/10 px-3 py-1.5" onPress={onMoveUp}>
                <Text className="text-white/80">↑ Up</Text>
              </Pressable>
            )}
            {onMoveDown && (
              <Pressable className="rounded-md bg-white/10 px-3 py-1.5" onPress={onMoveDown}>
                <Text className="text-white/80">↓ Down</Text>
              </Pressable>
            )}
            <View className="flex-1" />
            <Pressable className="rounded-md border border-red-400/50 px-3 py-1.5" onPress={onRemove}>
              <Text className="text-red-400">Remove group</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

/** Dollars field that reports whole cents; blank is $0 (free). */
function MoneyInput({ cents, onChange, label }: { cents: number; onChange: (cents: number) => void; label: string }) {
  const [text, setText] = useState(cents ? (cents / 100).toFixed(2) : "");
  return (
    <View className="flex-row items-center rounded-md bg-white/10 px-2">
      <Text className="text-xs text-white/50">{label}</Text>
      <TextInput
        className="w-14 py-1.5 text-white"
        placeholder="Free"
        placeholderTextColor="#9CA3AF"
        keyboardType="decimal-pad"
        value={text}
        onChangeText={(t) => {
          setText(t);
          const n = Number(t);
          if (t.trim() === "") onChange(0);
          else if (Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100));
        }}
      />
    </View>
  );
}
