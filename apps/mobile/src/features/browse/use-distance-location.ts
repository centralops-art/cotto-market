import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";

// Browse distance filter (HANDOFF §50 step 5). Founder decision 9: customers
// with location off don't get the filter at all, so "unavailable" hides it.
// Permission isn't asked until the customer picks a distance.

export type DistanceAvailability = "checking" | "available" | "unavailable";

const LOCATION_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Location timed out")), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

export function useDistanceLocation() {
  const [availability, setAvailability] = useState<DistanceAvailability>("checking");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [servicesOn, permission] = await Promise.all([
          Location.hasServicesEnabledAsync(),
          Location.getForegroundPermissionsAsync(),
        ]);
        if (cancelled) return;
        // Off at the system level, or the customer already said no: no filter.
        setAvailability(servicesOn && permission.status !== "denied" ? "available" : "unavailable");
      } catch {
        if (!cancelled) setAvailability("unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Asks for permission if needed and reads the position. False = filter now unavailable. */
  const locate = useCallback(async (): Promise<boolean> => {
    if (coords) return true;
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted || !(await Location.hasServicesEnabledAsync())) {
        setAvailability("unavailable");
        return false;
      }
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        LOCATION_TIMEOUT_MS
      );
      // ~100 m is plenty for a 5-mile filter; no need to send more.
      setCoords({
        lat: Math.round(position.coords.latitude * 1000) / 1000,
        lng: Math.round(position.coords.longitude * 1000) / 1000,
      });
      return true;
    } catch {
      setAvailability("unavailable");
      return false;
    } finally {
      setLocating(false);
    }
  }, [coords]);

  return { availability, coords, locating, locate };
}
