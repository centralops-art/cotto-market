import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";
import { invokeFunction } from "../../lib/invoke-function";

// Delivery warnings in the cart (HANDOFF.md §58 group 6), from the
// delivery-zone-check function:
//   * beyond the region's free delivery radius (driving distance from the
//     kitchen to the confirmed address, the same measure checkout bills on);
//   * no delivery driver on duty in the kitchen's region right now.

interface ZoneInfo {
  freeDeliveryMiles: number | null;
  beyondFreeRadius: boolean | null;
  hasActiveDriver: boolean;
}

export function useDeliveryZone(cartId: string | undefined, vendorId: string, coords: { lat: number; lng: number } | null) {
  return useQuery({
    queryKey: ["delivery_zone", cartId, vendorId, coords?.lat, coords?.lng],
    enabled: !!cartId,
    staleTime: 60_000,
    // Drivers go on and off duty: check again every minute while the cart is open.
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      const data = await invokeFunction<{ kitchens: Record<string, ZoneInfo> }>("delivery-zone-check", {
        cartId,
        vendorIds: [vendorId],
        deliveryAddress: coords,
      });
      return data.kitchens[vendorId] ?? null;
    },
  });
}

export function DeliveryZoneNotes({
  cartId,
  vendorId,
  coords,
}: {
  cartId: string | undefined;
  vendorId: string;
  coords: { lat: number; lng: number } | null;
}) {
  const zone = useDeliveryZone(cartId, vendorId, coords).data;
  if (!zone) return null;
  const miles = zone.freeDeliveryMiles;
  return (
    <View className="gap-2">
      {zone.beyondFreeRadius === true && (
        <View className="flex-row items-start gap-2 self-start rounded-md border border-cotto-accent/60 bg-cotto-accent/15 px-3 py-2">
          <Text className="text-cotto-accent">●</Text>
          <Text className="flex-1 text-sm text-white">
            Beyond the free delivery zone{miles != null ? ` (${miles} mi)` : ""}. A per-mile charge applies; you'll see it before paying.
          </Text>
        </View>
      )}
      {!zone.hasActiveDriver && (
        <View className="rounded-md border border-yellow-500/50 bg-yellow-500/10 px-3 py-2">
          <Text className="text-sm font-semibold text-yellow-300">No delivery drivers are on duty in this area right now.</Text>
          <Text className="text-sm text-white/80">
            You can still order. Cotto&apos;s dispatch team will look for a driver. If none is found, you can switch to pickup or get a
            refund.
          </Text>
        </View>
      )}
    </View>
  );
}
