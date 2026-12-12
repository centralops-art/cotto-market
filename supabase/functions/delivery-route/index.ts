// Route line for the Deliveries map (founder 2026-12-11). The driver taps a
// pickup pin; the app draws the driving route from the pickup (or through
// every bundle stop) to the drop-off.
//
// Points come only from the caller's own pool reads, through their JWT:
// pool_pickup_coords / pool_dropoff_coords (0067, 0094) for a single job,
// pool_delivery_bundles (0072) for a bundle. Those return rounded points
// (about 110 m) until the job is claimed, so the route ends near the
// customer, never at the door (founder: approximate until claimed). A job
// the caller can't see in the pool returns 404.
//
// Mapbox Directions, same token and call shape as compute-delivery-eta.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

type Point = { lat: number; lng: number };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const { suborderId, bundleId } = (await req.json()) as { suborderId?: string; bundleId?: string };
    if (!suborderId === !bundleId) return json({ error: "Send one of suborderId or bundleId" }, 400);

    const mapboxToken = Deno.env.get("MAPBOX_TOKEN");
    if (!mapboxToken) return json({ error: "Mapbox isn't configured yet -- set MAPBOX_TOKEN." }, 503);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    let stops: Point[];
    let dropoff: Point;
    if (suborderId) {
      const [pickupRes, dropoffRes] = await Promise.all([
        supabase.rpc("pool_pickup_coords", { so_ids: [suborderId] }),
        supabase.rpc("pool_dropoff_coords", { so_ids: [suborderId] }),
      ]);
      const pickup = pickupRes.data?.[0];
      const drop = dropoffRes.data?.[0];
      if (!pickup || !drop) return json({ error: "Job not found in your delivery pool" }, 404);
      stops = [{ lat: pickup.lat, lng: pickup.lng }];
      dropoff = { lat: drop.lat, lng: drop.lng };
    } else {
      const { data, error } = await supabase.rpc("pool_delivery_bundles");
      if (error) throw new Error(error.message);
      const bundle = (data ?? []).find((b: { delivery_bundle_id: string }) => b.delivery_bundle_id === bundleId) as
        | { dropoff_lat: number; dropoff_lng: number; stops: { stop_index: number; lat: number; lng: number }[] }
        | undefined;
      if (!bundle) return json({ error: "Bundle not found in your delivery pool" }, 404);
      stops = [...bundle.stops].sort((a, b) => a.stop_index - b.stop_index).map((s) => ({ lat: Number(s.lat), lng: Number(s.lng) }));
      dropoff = { lat: bundle.dropoff_lat, lng: bundle.dropoff_lng };
    }

    // Mapbox driving allows 25 waypoints; a bundle is far below that.
    const waypoints = [...stops, dropoff].slice(-25).map((p) => `${p.lng},${p.lat}`).join(";");
    const res = await fetch(
      `https://api.mapbox.com/directions/v5/mapbox/driving/${waypoints}` +
        `?access_token=${mapboxToken}&overview=full&geometries=geojson`
    );
    if (!res.ok) throw new Error(`Mapbox Directions error (${res.status})`);
    const route = (await res.json()).routes?.[0];
    const line = route?.geometry?.coordinates as [number, number][] | undefined;
    if (!line?.length) throw new Error("Mapbox Directions returned no route");

    return json({
      coordinates: line.map(([lng, lat]) => ({ latitude: lat, longitude: lng })),
      dropoff: { latitude: dropoff.lat, longitude: dropoff.lng },
      miles: route.distance / 1609.344,
      minutes: Math.round(route.duration / 60),
    });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
