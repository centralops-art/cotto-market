import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { DELIVERY_LINE2_MAX } from "@cotto/shared";
import { type AddressUI, fromSavedAddress, geocodeAddress } from "./address";
import {
  MAX_SAVED_ADDRESSES,
  SAVED_ADDRESS_LABEL_MAX,
  sameStreetAddress,
  useSavedAddresses,
} from "../../lib/saved-addresses";

/** Street / city / state / ZIP / instructions plus "Confirm address" (Mapbox lookup).
 *
 * With `savedAddresses` (the cart, HANDOFF.md §63 group 4): the customer's
 * saved addresses are offered above the form, most recently used first; an
 * empty form starts with the default one; and a newly confirmed address can
 * be saved with a label. */
export function AddressFields({
  value,
  onChange,
  savedAddresses = true,
}: {
  value: AddressUI;
  onChange: (patch: Partial<AddressUI>) => void;
  savedAddresses?: boolean;
}) {
  const saved = useSavedAddresses();
  const showSaved = savedAddresses && saved.enabled;
  const prefilled = useRef(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // An empty form starts with the default address, once.
  useEffect(() => {
    if (!showSaved || prefilled.current || !saved.defaultAddress) return;
    prefilled.current = true;
    if (!value.line1 && !value.coords) onChange(fromSavedAddress(saved.defaultAddress));
  }, [showSaved, saved.defaultAddress]);

  async function confirm() {
    onChange({ geocoding: true, error: null });
    const result = await geocodeAddress(value);
    if (!result.ok) onChange({ geocoding: false, coords: null, matched: null, error: result.error });
    else onChange({ geocoding: false, coords: result.coords, matched: result.matched });
  }

  // Editing the street, city, state or ZIP makes it a new address.
  const editPlace = (patch: Partial<AddressUI>) => onChange({ ...patch, coords: null, savedAddressId: null });

  const alreadySaved = saved.addresses.some((a) => sameStreetAddress(a, value));
  const canSave = showSaved && !!value.coords && !value.savedAddressId && !alreadySaved && saved.addresses.length < MAX_SAVED_ADDRESSES;

  async function saveAddress() {
    const name = label.trim();
    if (!name) return setSaveError("Give it a name, like Home or Work.");
    if (!value.coords) return;
    setSaving(true);
    setSaveError(null);
    try {
      const row = await saved.add({
        label: name,
        line1: value.line1.trim(),
        line2: value.line2.trim().slice(0, DELIVERY_LINE2_MAX) || null,
        city: value.city.trim(),
        state: value.state.trim().toUpperCase(),
        zip: value.zip.trim(),
        lat: value.coords.lat,
        lng: value.coords.lng,
        instructions: value.instructions.trim() || null,
      });
      onChange({ savedAddressId: row.id });
      setSaveOpen(false);
      setLabel("");
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View className="gap-2">
      {showSaved && saved.addresses.length > 0 && (
        <View className="gap-1.5">
          <Text className="text-sm text-white/60">Saved addresses</Text>
          <View className="flex-row flex-wrap gap-2">
            {saved.addresses.map((a) => {
              const on = value.savedAddressId === a.id;
              return (
                <Pressable
                  key={a.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Use ${a.label}: ${a.line1}, ${a.city}`}
                  onPress={() => onChange(fromSavedAddress(a))}
                  className={`max-w-full rounded-lg border px-3 py-1.5 ${on ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
                >
                  <Text numberOfLines={1} className={on ? "font-semibold text-cotto-accent" : "font-semibold text-white"}>
                    {a.label}
                    {a.is_default ? " · Default" : ""}
                  </Text>
                  <Text numberOfLines={1} className="text-xs text-white/60">
                    {a.line1}, {a.city}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <TextInput
        className="rounded-md bg-white/10 px-3 py-2 text-white"
        placeholder="Street address"
        placeholderTextColor="#9CA3AF"
        value={value.line1}
        onChangeText={(t) => editPlace({ line1: t })}
      />
      {/* Not part of the map lookup, so changing it keeps the confirmed address. */}
      <TextInput
        className="rounded-md bg-white/10 px-3 py-2 text-white"
        placeholder="Apt, suite or unit (optional)"
        placeholderTextColor="#9CA3AF"
        maxLength={DELIVERY_LINE2_MAX}
        value={value.line2}
        onChangeText={(t) => onChange({ line2: t })}
      />
      <View className="flex-row gap-2">
        <TextInput
          className="flex-1 rounded-md bg-white/10 px-3 py-2 text-white"
          placeholder="City"
          placeholderTextColor="#9CA3AF"
          value={value.city}
          onChangeText={(t) => editPlace({ city: t })}
        />
        <TextInput
          className="w-20 rounded-md bg-white/10 px-3 py-2 text-white"
          placeholder="State"
          placeholderTextColor="#9CA3AF"
          maxLength={2}
          autoCapitalize="characters"
          value={value.state}
          onChangeText={(t) => editPlace({ state: t })}
        />
        <TextInput
          className="w-20 rounded-md bg-white/10 px-3 py-2 text-white"
          placeholder="ZIP"
          placeholderTextColor="#9CA3AF"
          keyboardType="number-pad"
          maxLength={5}
          value={value.zip}
          onChangeText={(t) => editPlace({ zip: t })}
        />
      </View>
      <TextInput
        className="rounded-md bg-white/10 px-3 py-2 text-white"
        placeholder="Delivery instructions (optional)"
        placeholderTextColor="#9CA3AF"
        value={value.instructions}
        onChangeText={(t) => onChange({ instructions: t })}
      />
      <Pressable className="items-center rounded-md border border-white/20 py-2 disabled:opacity-50" disabled={value.geocoding} onPress={confirm}>
        {value.geocoding ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text className="text-white">{value.coords ? "Address confirmed" : "Confirm address"}</Text>
        )}
      </Pressable>
      {value.coords && value.matched && <Text className="text-sm text-white/60">Found: {value.matched}</Text>}
      {value.error && <Text className="text-sm text-red-400">{value.error}</Text>}

      {canSave &&
        (saveOpen ? (
          <View className="gap-2 rounded-md border border-white/10 p-3">
            <Text className="text-sm text-white/70">Name this address (only you see it)</Text>
            <View className="flex-row gap-2">
              <TextInput
                className="flex-1 rounded-md bg-white/10 px-3 py-2 text-white"
                placeholder="Home"
                placeholderTextColor="#9CA3AF"
                maxLength={SAVED_ADDRESS_LABEL_MAX}
                value={label}
                onChangeText={(t) => {
                  setLabel(t);
                  setSaveError(null);
                }}
                editable={!saving}
                autoFocus
              />
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={saveAddress}
                className="items-center justify-center rounded-md bg-cotto-accent px-4 disabled:opacity-50"
              >
                {saving ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Save</Text>}
              </Pressable>
            </View>
            {saveError && <Text className="text-sm text-red-400">{saveError}</Text>}
          </View>
        ) : (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setSaveOpen(true)} className="self-start">
            <Text className="text-sm text-cotto-accent">Save this address for next time</Text>
          </Pressable>
        ))}
    </View>
  );
}
