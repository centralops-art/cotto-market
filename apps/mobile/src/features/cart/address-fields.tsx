import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { DELIVERY_LINE2_MAX } from "@cotto/shared";
import { type AddressUI, geocodeAddress } from "./address";

/** Street / city / state / ZIP / instructions plus "Confirm address" (Mapbox lookup). */
export function AddressFields({ value, onChange }: { value: AddressUI; onChange: (patch: Partial<AddressUI>) => void }) {
  async function confirm() {
    onChange({ geocoding: true, error: null });
    const result = await geocodeAddress(value);
    if (!result.ok) onChange({ geocoding: false, coords: null, matched: null, error: result.error });
    else onChange({ geocoding: false, coords: result.coords, matched: result.matched });
  }

  return (
    <View className="gap-2">
      <TextInput
        className="rounded-md bg-white/10 px-3 py-2 text-white"
        placeholder="Street address"
        placeholderTextColor="#9CA3AF"
        value={value.line1}
        onChangeText={(t) => onChange({ line1: t, coords: null })}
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
          onChangeText={(t) => onChange({ city: t, coords: null })}
        />
        <TextInput
          className="w-20 rounded-md bg-white/10 px-3 py-2 text-white"
          placeholder="State"
          placeholderTextColor="#9CA3AF"
          maxLength={2}
          autoCapitalize="characters"
          value={value.state}
          onChangeText={(t) => onChange({ state: t, coords: null })}
        />
        <TextInput
          className="w-20 rounded-md bg-white/10 px-3 py-2 text-white"
          placeholder="ZIP"
          placeholderTextColor="#9CA3AF"
          keyboardType="number-pad"
          maxLength={5}
          value={value.zip}
          onChangeText={(t) => onChange({ zip: t, coords: null })}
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
    </View>
  );
}
