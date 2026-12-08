import {
  FOOD_TAG_GROUPS,
  MAX_FOOD_TAG_LENGTH,
  MAX_FOOD_TAGS,
  canonicalFoodTag,
  cleanFoodTags,
  foodTagKey,
  foodTagProblem,
  foodTagsProblem,
} from "@cotto/shared";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";

interface Props {
  value: string[];
  onSave: (tags: string[]) => Promise<void>;
}

/** Food tags (HANDOFF.md §63 group 2): up to 10 from the default list or the
 * cook's own. Shown on Browse cards and used by search and the food-type
 * filter. The database re-checks every rule on save. */
export function FoodTagsSection({ value, onSave }: Props) {
  const [selected, setSelected] = useState<string[]>(() => cleanFoodTags(value));
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedKeys = new Set(selected.map(foodTagKey));
  const full = selected.length >= MAX_FOOD_TAGS;

  function changed(next: string[]) {
    setSaved(false);
    setError(null);
    setSelected(next);
  }

  function toggle(tag: string) {
    const key = foodTagKey(tag);
    if (selectedKeys.has(key)) changed(selected.filter((t) => foodTagKey(t) !== key));
    else if (!full) changed([...selected, tag]);
  }

  function addCustom() {
    const tag = canonicalFoodTag(custom);
    const problem = foodTagProblem(tag);
    if (problem) return setCustomError(problem);
    if (selectedKeys.has(foodTagKey(tag))) return setCustomError("You already have that tag.");
    if (full) return setCustomError(`You can have up to ${MAX_FOOD_TAGS} tags. Remove one first.`);
    setCustomError(null);
    setCustom("");
    changed([...selected, tag]);
  }

  async function onSubmit() {
    const problem = foodTagsProblem(selected);
    if (problem) return setError(problem);
    setSaving(true);
    setSaved(false);
    try {
      await onSave(cleanFoodTags(selected));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View className="gap-3 border-b border-white/10 pb-6">
      <Text className="text-lg font-bold text-white">Food tags</Text>
      <Text className="text-sm text-white/60">
        Pick up to {MAX_FOOD_TAGS} tags for the food you offer. They show on your Browse card and help customers find
        you in search and filters.
      </Text>

      <Text className="text-sm text-white/70">
        Your tags ({selected.length}/{MAX_FOOD_TAGS})
      </Text>
      {selected.length === 0 ? (
        <Text className="text-sm text-white/40">No tags yet.</Text>
      ) : (
        <View className="flex-row flex-wrap gap-2">
          {selected.map((tag) => (
            <Pressable
              key={foodTagKey(tag)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${tag}`}
              disabled={saving}
              onPress={() => toggle(tag)}
              className="flex-row items-center gap-1 rounded-full border border-cotto-accent bg-cotto-accent/20 px-3 py-1.5"
            >
              <Text className="text-cotto-accent">{tag}</Text>
              <Text className="text-cotto-accent">✕</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View className="gap-2">
        {FOOD_TAG_GROUPS.map((group) => {
          const open = openGroup === group.title;
          const count = group.tags.filter((t) => selectedKeys.has(foodTagKey(t))).length;
          return (
            <View key={group.title} className="rounded-lg border border-white/10">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setOpenGroup(open ? null : group.title)}
                className="flex-row items-center justify-between px-3 py-2.5"
              >
                <Text className="flex-1 text-white">
                  {group.title}
                  {count > 0 ? ` (${count})` : ""}
                </Text>
                <Text className="text-white/60">{open ? "▴" : "▾"}</Text>
              </Pressable>
              {open && (
                <View className="flex-row flex-wrap gap-2 px-3 pb-3">
                  {group.tags.map((tag) => {
                    const on = selectedKeys.has(foodTagKey(tag));
                    const blocked = !on && full;
                    return (
                      <Pressable
                        key={tag}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on, disabled: saving || blocked }}
                        disabled={saving || blocked}
                        onPress={() => toggle(tag)}
                        className={`rounded-full border px-3 py-1.5 ${on ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"} ${
                          blocked ? "opacity-40" : ""
                        }`}
                      >
                        <Text className={on ? "text-cotto-accent" : "text-white/70"}>{tag}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}
      </View>

      <Text className="text-sm text-white/70">Add your own</Text>
      <View className="flex-row gap-2">
        <TextInput
          className="flex-1 rounded-lg bg-white/10 px-4 py-3 text-white"
          placeholder="Birria"
          placeholderTextColor="#9CA3AF"
          value={custom}
          maxLength={MAX_FOOD_TAG_LENGTH + 5}
          onChangeText={(text) => {
            setCustom(text);
            setCustomError(null);
          }}
          onSubmitEditing={addCustom}
          returnKeyType="done"
          editable={!saving}
        />
        <Pressable
          accessibilityRole="button"
          disabled={saving || !custom.trim()}
          onPress={addCustom}
          className="items-center justify-center rounded-lg border border-cotto-accent px-4 disabled:opacity-50"
        >
          <Text className="text-cotto-accent">Add</Text>
        </Pressable>
      </View>
      <Text className="text-xs text-white/40">Up to {MAX_FOOD_TAG_LENGTH} characters.</Text>
      {customError && <Text className="text-red-400">{customError}</Text>}

      {error && <Text className="text-red-400">{error}</Text>}
      <Pressable className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50" disabled={saving} onPress={onSubmit}>
        {saving ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Save food tags</Text>}
      </Pressable>
      {saved && <Text className="text-center text-white/60">Saved.</Text>}
    </View>
  );
}
