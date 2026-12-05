import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import { supabase } from "../../lib/supabase";

// Map of the kitchens in the cart (HANDOFF.md §58 group 7 part B). Pan and
// zoom (founder's requirement). Apple Maps on iOS, Google Maps on Android
// (key from the GOOGLE_MAPS_ANDROID_API_KEY build variable, app.config.ts).
//
// A kitchen that shows its address gets a pin. One that keeps it private
// gets a shaded area instead (founder's choice): cart_map_kitchens (0082)
// returns its point rounded to 2 decimals, so the kitchen is within about
// 0.45 mi of it; the 800 m circle always contains it.

const ACCENT = "#D96A3E";
const DELIVERY = "#3B82F6";
const PRIVATE_AREA_METERS = 800;

interface KitchenPoint {
  vendor_id: string;
  storefront_name: string;
  lat: number;
  lng: number;
  exact: boolean;
}

type LatLng = { latitude: number; longitude: number };

export function CartMap({
  cartId,
  vendorIds,
  deliveryPoints,
  onGestureChange,
}: {
  cartId: string | undefined;
  vendorIds: string[];
  deliveryPoints: { lat: number; lng: number }[];
  // The cart scrolls; while a finger is on the map, the map gets the drag.
  onGestureChange: (active: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const mapRef = useRef<MapView>(null);
  const kitchensQuery = useQuery({
    queryKey: ["cart_map_kitchens", cartId, [...vendorIds].sort().join(",")],
    enabled: !!cartId && vendorIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cart_map_kitchens", { p_cart_id: cartId! });
      if (error) throw error;
      return (data ?? []) as KitchenPoint[];
    },
  });
  const kitchens = kitchensQuery.data ?? [];
  if (kitchens.length === 0) return null;

  const points: LatLng[] = [
    ...kitchens.map((k) => ({ latitude: k.lat, longitude: k.lng })),
    ...deliveryPoints.map((p) => ({ latitude: p.lat, longitude: p.lng })),
  ];
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const initialRegion = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.04, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.04, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
  };
  const anyPrivate = kitchens.some((k) => !k.exact);

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text className="font-semibold text-white">Map</Text>
        <Pressable hitSlop={8} onPress={() => setOpen((o) => !o)}>
          <Text className="text-sm text-cotto-accent">{open ? "Hide map" : "Show map"}</Text>
        </Pressable>
      </View>
      {open && (
        <>
          <View
            className="h-60 overflow-hidden rounded-lg"
            onTouchStart={() => onGestureChange(true)}
            onTouchEnd={() => onGestureChange(false)}
            onTouchCancel={() => onGestureChange(false)}
          >
            <MapView
              ref={mapRef}
              style={{ flex: 1 }}
              initialRegion={initialRegion}
              onMapReady={() =>
                points.length > 1 &&
                mapRef.current?.fitToCoordinates(points, {
                  edgePadding: { top: 48, right: 48, bottom: 48, left: 48 },
                  animated: false,
                })
              }
              rotateEnabled={false}
              pitchEnabled={false}
              toolbarEnabled={false}
            >
              {kitchens.map((k) =>
                k.exact ? (
                  <Marker
                    key={k.vendor_id}
                    coordinate={{ latitude: k.lat, longitude: k.lng }}
                    title={k.storefront_name}
                    pinColor={ACCENT}
                  />
                ) : (
                  <Circle
                    key={k.vendor_id}
                    center={{ latitude: k.lat, longitude: k.lng }}
                    radius={PRIVATE_AREA_METERS}
                    fillColor="rgba(217, 106, 62, 0.2)"
                    strokeColor={ACCENT}
                    strokeWidth={1}
                  />
                )
              )}
              {deliveryPoints.map((p) => (
                <Marker
                  key={`delivery-${p.lat},${p.lng}`}
                  coordinate={{ latitude: p.lat, longitude: p.lng }}
                  title="Delivery address"
                  pinColor={DELIVERY}
                />
              ))}
            </MapView>
          </View>
          <Text className="text-xs text-white/50">
            Orange pins: kitchens.{deliveryPoints.length > 0 ? " Blue pin: your delivery address." : ""}
            {anyPrivate
              ? ` Shaded circles: ${kitchens
                  .filter((k) => !k.exact)
                  .map((k) => k.storefront_name)
                  .join(", ")}, which keep${kitchens.filter((k) => !k.exact).length === 1 ? "s" : ""} the street address private (approximate area).`
              : ""}
          </Text>
        </>
      )}
    </View>
  );
}
