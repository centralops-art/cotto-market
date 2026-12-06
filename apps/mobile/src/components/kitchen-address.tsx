import { useQuery } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";
import { openAddress, openDirections } from "../lib/open-maps";
import { supabase } from "../lib/supabase";

// A kitchen's street address on its storefront, only when the cook shows it
// (HANDOFF.md §58 group 7). vendor_public_address (0081) returns nothing for
// a kitchen that keeps its address private.

export interface KitchenAddressValue {
  address_line1: string;
  address_line2?: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  lat: number | null;
  lng: number | null;
}

export function usePublicKitchenAddress(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["vendor_public_address", vendorId],
    enabled: !!vendorId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("vendor_public_address", { p_vendor_id: vendorId! });
      if (error) throw error;
      return (data?.[0] ?? null) as KitchenAddressValue | null;
    },
  });
}

export function KitchenAddress({
  address,
  accent,
  textColor = "rgba(255,255,255,0.7)",
}: {
  address: KitchenAddressValue;
  accent: string;
  textColor?: string;
}) {
  const cityLine = [address.city, [address.state, address.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-1">
        <Text style={{ color: textColor }}>
          {address.address_line2 ? `${address.address_line1}, ${address.address_line2}` : address.address_line1}
        </Text>
        {cityLine ? <Text style={{ color: textColor }}>{cityLine}</Text> : null}
      </View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Directions to this kitchen"
        hitSlop={8}
        onPress={() =>
          address.lat != null && address.lng != null
            ? openDirections(address.lat, address.lng)
            : openAddress(`${address.address_line1}, ${cityLine}`)
        }
      >
        <Text style={{ color: accent }}>Directions</Text>
      </Pressable>
    </View>
  );
}
