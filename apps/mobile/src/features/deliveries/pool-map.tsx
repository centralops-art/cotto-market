import { formatCents } from "@cotto/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { supabase } from "../../lib/supabase";

// Map of the Available delivery pool (founder 2026-12-11). Orange pins are
// pickups (kitchens). Tapping one draws the driving route to that job's
// drop-off: a blue line and a blue drop-off pin, so the destination never
// looks like a pickup. A bundle's route runs through every kitchen.
//
// Founder's rule: approximate until claimed. Every point here comes from the
// pool reads (pool_pickup_coords, pool_dropoff_coords, pool_delivery_bundles),
// which round to 3 decimals (about 110 m) for unclaimed jobs, and the route
// comes from delivery-route, which uses the same rounded points.

const PICKUP = "#D96A3E";
const DROPOFF = "#3B82F6";

export interface PoolMapJob {
  kind: "single" | "bundle";
  id: string;
  title: string;
  detail: string;
  payoutCents: number;
  /** Pickup points: one for a single job, one per kitchen for a bundle. */
  pickups: { lat: number; lng: number }[];
  onClaim: () => void;
}

type LatLng = { latitude: number; longitude: number };
interface RouteResult {
  coordinates: LatLng[];
  dropoff: LatLng;
  miles: number;
  minutes: number;
}

const pointKey = (p: { lat: number; lng: number }) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;

export function PoolMap({
  jobs,
  driver,
  claiming,
  onGestureChange,
}: {
  jobs: PoolMapJob[];
  driver: { lat: number; lng: number } | null;
  claiming: boolean;
  // The Deliveries screen scrolls; while a finger is on the map, the map gets the drag.
  onGestureChange: (active: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const mapRef = useRef<MapView>(null);
  // Jobs that share a kitchen share a pin; the card steps through them.
  const [selected, setSelected] = useState<{ key: string; index: number } | null>(null);

  const pins = new Map<string, { point: { lat: number; lng: number }; jobs: PoolMapJob[] }>();
  for (const job of jobs) {
    for (const p of job.pickups) {
      const key = pointKey(p);
      const pin = pins.get(key) ?? { point: p, jobs: [] };
      if (!pin.jobs.includes(job)) pin.jobs.push(job);
      pins.set(key, pin);
    }
  }

  const selectedPin = selected ? pins.get(selected.key) : undefined;
  const selectedJob = selectedPin ? selectedPin.jobs[Math.min(selected!.index, selectedPin.jobs.length - 1)] : undefined;

  const routeQuery = useQuery({
    queryKey: ["delivery_route", selectedJob?.kind, selectedJob?.id],
    enabled: !!selectedJob,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("delivery-route", {
        body: selectedJob!.kind === "single" ? { suborderId: selectedJob!.id } : { bundleId: selectedJob!.id },
      });
      if (error) throw error;
      return data as RouteResult;
    },
  });
  const route = selectedJob ? routeQuery.data : undefined;

  // Zoom to the whole route once it arrives.
  useEffect(() => {
    if (!route) return;
    mapRef.current?.fitToCoordinates(route.coordinates, {
      edgePadding: { top: 48, right: 48, bottom: 48, left: 48 },
      animated: true,
    });
  }, [route]);

  // A claimed (or vanished) job drops out of the pool; clear its selection.
  useEffect(() => {
    if (selected && !pins.has(selected.key)) setSelected(null);
  });

  if (pins.size === 0) return null;

  const points: LatLng[] = [...pins.values()].map((p) => ({ latitude: p.point.lat, longitude: p.point.lng }));
  if (driver) points.push({ latitude: driver.lat, longitude: driver.lng });
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const initialRegion = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.04, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.04, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
  };

  const pinCount = selectedPin?.jobs.length ?? 0;
  const index = selectedPin ? Math.min(selected!.index, pinCount - 1) : 0;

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
            className="h-72 overflow-hidden rounded-lg"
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
              showsUserLocation
              rotateEnabled={false}
              pitchEnabled={false}
              toolbarEnabled={false}
              onPress={(e) => {
                // A tap on empty map clears the route; a marker tap arrives here too on Android.
                if (e.nativeEvent.action !== "marker-press") setSelected(null);
              }}
            >
              {route && <Polyline coordinates={route.coordinates} strokeColor={DROPOFF} strokeWidth={5} />}
              {[...pins.entries()].map(([key, pin]) => (
                <Marker
                  key={`pickup-${key}`}
                  coordinate={{ latitude: pin.point.lat, longitude: pin.point.lng }}
                  pinColor={PICKUP}
                  opacity={selected && selected.key !== key ? 0.6 : 1}
                  onPress={(e) => {
                    e.stopPropagation();
                    setSelected({ key, index: 0 });
                  }}
                />
              ))}
              {route && (
                <Marker key="dropoff" coordinate={route.dropoff} pinColor={DROPOFF} title="Drop-off (approximate)" />
              )}
            </MapView>
          </View>

          {selectedJob ? (
            <View className="gap-2 rounded-lg border border-white/15 bg-white/5 p-4">
              <View className="flex-row items-start justify-between gap-3">
                <Text className="flex-1 font-semibold text-white">{selectedJob.title}</Text>
                <Text className="font-semibold text-cotto-accent">Est. {formatCents(selectedJob.payoutCents)}</Text>
              </View>
              <Text className="text-sm text-white/60">{selectedJob.detail}</Text>
              <Text className="text-sm" style={{ color: DROPOFF }}>
                {routeQuery.isLoading
                  ? "Loading route..."
                  : route
                    ? `Route to drop-off: ${route.miles.toFixed(1)} mi · about ${route.minutes} min`
                    : "Route unavailable right now."}
              </Text>
              {pinCount > 1 && (
                <View className="flex-row items-center justify-between">
                  <Pressable
                    hitSlop={8}
                    disabled={index === 0}
                    onPress={() => setSelected({ key: selected!.key, index: index - 1 })}
                  >
                    <Text className={index === 0 ? "text-white/30" : "text-cotto-accent"}>Previous</Text>
                  </Pressable>
                  <Text className="text-xs text-white/50">
                    Job {index + 1} of {pinCount} at this pickup
                  </Text>
                  <Pressable
                    hitSlop={8}
                    disabled={index >= pinCount - 1}
                    onPress={() => setSelected({ key: selected!.key, index: index + 1 })}
                  >
                    <Text className={index >= pinCount - 1 ? "text-white/30" : "text-cotto-accent"}>Next</Text>
                  </Pressable>
                </View>
              )}
              <Pressable
                className="mt-1 items-center rounded-lg bg-cotto-accent py-2 disabled:opacity-50"
                disabled={claiming}
                onPress={selectedJob.onClaim}
              >
                {claiming ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text className="font-semibold text-white">{selectedJob.kind === "bundle" ? "Claim bundle" : "Claim"}</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          <Text className="text-xs text-white/50">
            Orange pins: pickups. Tap one to see the route (blue) to its drop-off (blue pin). Locations are approximate,
            within about a block, until you claim the job.
          </Text>
        </>
      )}
    </View>
  );
}
