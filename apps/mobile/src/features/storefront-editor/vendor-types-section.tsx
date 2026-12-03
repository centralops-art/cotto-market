import { businessBasicsSchema, VENDOR_TYPE_LABELS, VENDOR_TYPES, type VendorType } from "@cotto/shared";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

interface Props {
  value: string[];
  onSave: (types: VendorType[]) => Promise<void>;
}

// Vendors grow and change: a home cook adds pop-ups, a food truck downsizes.
// Same multi-select as onboarding's business basics step, editable any time.
export function VendorTypesSection({ value, onSave }: Props) {
  const [selected, setSelected] = useState<VendorType[]>(() =>
    VENDOR_TYPES.filter((t) => value.includes(t)),
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(type: VendorType) {
    setSaved(false);
    setError(null);
    setSelected((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  }

  async function onSubmit() {
    setSaved(false);
    const result = businessBasicsSchema.shape.vendorTypes.safeParse(selected);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Choose at least one vendor type");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      // Keep the canonical order so the list reads the same everywhere.
      await onSave(VENDOR_TYPES.filter((t) => result.data.includes(t)));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View className="gap-3 border-b border-white/10 pb-6">
      <Text className="text-lg font-bold text-white">Vendor type</Text>
      <Text className="text-sm text-white/60">
        Choose every way you sell. Customers can filter by these when browsing, so keep them current as your business
        changes.
      </Text>

      <View className="flex-row flex-wrap gap-2">
        {VENDOR_TYPES.map((type) => {
          const on = selected.includes(type);
          return (
            <Pressable
              key={type}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: saving }}
              disabled={saving}
              className={`rounded-full border px-3 py-2 ${on ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
              onPress={() => toggle(type)}
            >
              <Text className={on ? "text-cotto-accent" : "text-white/70"}>{VENDOR_TYPE_LABELS[type]}</Text>
            </Pressable>
          );
        })}
      </View>

      {error && <Text className="text-red-400">{error}</Text>}

      <Pressable
        className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
        disabled={saving}
        onPress={onSubmit}
      >
        {saving ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Save vendor type</Text>}
      </Pressable>
      {saved && <Text className="text-center text-white/60">Saved.</Text>}
    </View>
  );
}
