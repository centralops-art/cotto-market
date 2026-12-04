// Prices bundled delivery for the cart (HANDOFF.md §40 step 4). Creates
// nothing; the cart calls it whenever the bundle choices, the delivery time or
// the address change, to show the bundle next to separate deliveries.
//
// Request: { cartId, vendorIds, windowAt, deliveryAddress }
//   vendorIds: the delivery kitchens the customer toggled into bundling at this
//   time, in cart order.
// Response: {
//   maxRouteMiles,
//   kitchens: { [vendorId]: { directMiles, singleDeliveryFeeCents } },
//   bundles: [{ vendorIds (billing order, farthest first), routeMiles,
//               firstStopDirectMiles, ...fee breakdown,
//               separateDeliveryFeeCents }],
//   singles: [vendorId],  // left over (alone, too far, or another region)
//   singleReasons: { [vendorId]: "route_too_long" | "different_region" | "alone" }
// }
// Kitchens are grouped by region first (§50: a bundle never crosses regions;
// each kitchen is priced with its own region's fees). Within a region,
// bundles are filled in cart order until the next kitchen would take the
// route past that region's limit; that kitchen starts the next bundle. Each
// bundle carries its regionId and maxRouteMiles; the top-level maxRouteMiles
// (first kitchen's region) is kept for app builds before §50.
//
// Requires MAPBOX_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import {
  calculateBundleDeliveryFee,
  calculateDeliveryFeeCents,
  directMiles,
  isValidDeliveryWindow,
  planBundles,
  routeMiles,
  type WeekHours,
} from "../_shared/bundle-pricing.ts";
import { type DeliveryAddress, validAddress } from "../_shared/checkout-kitchen.ts";

const MAX_KITCHENS = 20; // Mapbox Directions takes at most 25 waypoints.

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);
    const mapboxToken = Deno.env.get("MAPBOX_TOKEN");
    if (!mapboxToken) return json({ error: "Mapbox isn't configured yet -- set MAPBOX_TOKEN." }, 503);

    const { cartId, vendorIds, windowAt, deliveryAddress } = (await req.json()) as {
      cartId?: string;
      vendorIds?: string[];
      windowAt?: string;
      deliveryAddress?: DeliveryAddress;
    };
    if (!cartId || !Array.isArray(vendorIds) || !windowAt) return json({ error: "cartId, vendorIds and windowAt are required" }, 400);
    if (!validAddress(deliveryAddress)) return json({ error: "Confirm the delivery address first." }, 400);
    const ids = [...new Set(vendorIds)];
    if (ids.length !== vendorIds.length) return json({ error: "Each kitchen can only be listed once" }, 400);
    if (ids.length > MAX_KITCHENS) return json({ error: `Bundle at most ${MAX_KITCHENS} kitchens` }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401);

    const { data: cart } = await supabase.from("carts").select("id, profile_id, status").eq("id", cartId).maybeSingle();
    if (!cart || cart.profile_id !== user.id) return json({ error: "Cart not found or not yours" }, 404);

    const { data: cartItems, error: itemsError } = await supabase
      .from("cart_items")
      .select("menu_items(vendor_id)")
      .eq("cart_id", cartId);
    if (itemsError) throw itemsError;
    const inCart = new Set((cartItems ?? []).map((i) => (i.menu_items as unknown as { vendor_id: string } | null)?.vendor_id));
    if (ids.some((id) => !inCart.has(id))) return json({ error: "One of these kitchens isn't in your cart anymore." }, 409);

    const { data: vendors, error: vendorError } = await service
      .from("vendors")
      .select("id, storefront_name, status, region_id, lat, lng, hours")
      .in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
    if (vendorError) throw vendorError;
    const byId = new Map((vendors ?? []).map((v) => [v.id, v]));
    for (const id of ids) {
      const v = byId.get(id);
      if (!v || v.status !== "active" || !v.region_id) {
        return json({ error: `${v?.storefront_name ?? "A kitchen"} is no longer available for delivery.` }, 409);
      }
      if (v.lat == null || v.lng == null) return json({ error: `${v.storefront_name} can't take delivery orders yet.` }, 409);
    }

    // Each kitchen is priced with its own region's fees, and only kitchens in
    // the same region can share a route (§50).
    const regionIdOf = (id: string) => byId.get(id)!.region_id!;
    const regionIds = [...new Set(ids.map(regionIdOf))];
    const { data: regionRows, error: regionError } = regionIds.length
      ? await service.from("regions").select("*").in("id", regionIds)
      : await service.from("regions").select("*").eq("is_active", true).limit(1);
    if (regionError) throw regionError;
    const regions = new Map((regionRows ?? []).map((r) => [r.id, r]));
    for (const rid of regionIds) if (!regions.has(rid)) throw new Error(`Region ${rid} not found`);
    // Top-level limit kept for app builds before §50: the first kitchen's region.
    const headlineRegion = regions.get(regionIds[0]) ?? regionRows?.[0];
    if (!headlineRegion) throw new Error("No active region configured");

    const window = new Date(windowAt);
    const check = isValidDeliveryWindow(
      ids.map((id) => ({
        name: byId.get(id)!.storefront_name,
        hours: byId.get(id)!.hours as WeekHours,
        timeZone: regions.get(regionIdOf(id))!.time_zone,
      })),
      window
    );
    if (!check.ok) return json({ error: check.reason, code: "bad_delivery_time" }, 400);

    const customer = { lat: deliveryAddress.lat, lng: deliveryAddress.lng };
    const kitchens: Record<string, { directMiles: number; singleDeliveryFeeCents: number }> = {};
    const candidates = await Promise.all(
      ids.map(async (id) => {
        const v = byId.get(id)!;
        const miles = await directMiles({ lat: v.lat, lng: v.lng }, customer, mapboxToken);
        kitchens[id] = {
          directMiles: round1(miles),
          singleDeliveryFeeCents: calculateDeliveryFeeCents(regions.get(regionIdOf(id))!, miles),
        };
        return { id, directMiles: miles };
      })
    );

    // Plan each region's kitchens separately, keeping cart order within it.
    const bundles: Array<Record<string, unknown>> = [];
    const singles: string[] = [];
    // Why a kitchen is delivered on its own (newer app builds show this).
    const singleReasons: Record<string, "route_too_long" | "different_region" | "alone"> = {};
    for (const rid of regionIds) {
      const region = regions.get(rid)!;
      const group = candidates.filter((c) => regionIdOf(c.id) === rid);
      const plan = await planBundles(
        group,
        (stops) => routeMiles(stops.map((s) => ({ lat: byId.get(s.id)!.lat, lng: byId.get(s.id)!.lng })), customer, mapboxToken),
        Number(region.max_bundle_route_miles)
      );
      for (const b of plan.bundles) {
        const breakdown = calculateBundleDeliveryFee(region, {
          routeMiles: b.routeMiles,
          firstStopDirectMiles: b.stops[0].directMiles,
          stopCount: b.stops.length,
        });
        bundles.push({
          vendorIds: b.stops.map((s) => s.id),
          regionId: rid,
          maxRouteMiles: Number(region.max_bundle_route_miles),
          routeMiles: round1(b.routeMiles),
          firstStopDirectMiles: round1(b.stops[0].directMiles),
          ...breakdown,
          separateDeliveryFeeCents: b.stops.reduce((sum, s) => sum + kitchens[s.id].singleDeliveryFeeCents, 0),
        });
      }
      for (const s of plan.singles) {
        singles.push(s.id);
        singleReasons[s.id] = group.length > 1 ? "route_too_long" : ids.length > 1 ? "different_region" : "alone";
      }
    }
    // Keep singles in cart order, as before.
    singles.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));

    return json({
      maxRouteMiles: Number(headlineRegion.max_bundle_route_miles),
      kitchens,
      bundles,
      singles,
      singleReasons,
    });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function round1(miles: number): number {
  return Math.round(miles * 10) / 10;
}
