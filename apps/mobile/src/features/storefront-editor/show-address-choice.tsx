import { Switch, Text, View } from "react-native";

// The cook's choice to show their street address to customers (HANDOFF.md
// §58 group 7). Used in Edit Storefront and the signup address step.
export function ShowAddressChoice({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View className="flex-row items-center gap-3 rounded-lg bg-white/5 px-4 py-3">
      <View className="flex-1 gap-1">
        <Text className="font-semibold text-white">Show my street address to customers</Text>
        <Text className="text-sm text-white/60">
          {value
            ? "Customers see your address on your storefront, with directions."
            : "Customers won't see it. Drivers still get it for pickups."}
        </Text>
      </View>
      <Switch
        accessibilityLabel="Show my street address to customers"
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: "#D96A3E", false: "#4B5563" }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}
