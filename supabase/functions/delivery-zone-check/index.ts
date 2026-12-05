// Delivery warnings for the cart (HANDOFF.md §58 group 6).
//
// For each kitchen in the caller's cart:
//   * beyondFreeRadius: is the driving distance from the kitchen to the
//     delivery address past the region's current free_delivery_miles? Same
//     measure checkout bills on (Mapbox Directions, one way), so the badge
//     agrees with the fee. null until an address is confirmed, or if Mapbox
//     fails.
//   * hasActiveDriver: is at least one delivery-active driver on duty whose
//     kitchen is in the same region (the pool rule, can_view_pool_*)?
// Only yes/no answers come back, never a distance or a driver.
//
// Request: { cartId, vendorIds, deliveryAddress?: { lat, lng } }
// Response: { kitchens: { [vendorId]: { freeDeliveryMiles, beyondFreeRadius, hasActiveDriver } } }
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { directMiles } from "../_shared/bundle-pricing.ts";

const MAX_KITCHENS = 20;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const { cartId, vendorIds, deliveryAddress } = (await req.json()) as {
      cartId?: string;
      vendorIds?: string[];
      deliveryAddress?: { lat?: number; lng?: number } | null;
    };
    if (!cartId || !Array.isArray(vendorIds) || vendorIds.length === 0) {
      return json({ error: "cartId and vendorIds are required" }, 400);
    }
    const ids = [...new Set(vendorIds)];
    if (ids.length > MAX_KITCHENS) return json({ error: `At most ${MAX_KITCHENS} kitchens` }, 400);
    const customer =
      deliveryAddress &&
      typeof deliveryAddress.lat === "number" &&
      typeof deliveryAddress.lng === "number" &&
      Number.isFinite(deliveryAddress.lat) &&
      Number.isFinite(deliveryAddress.lng)
        ? { lat: deliveryAddress.lat, lng: deliveryAddress.lng }
        : null;

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401);

    // Only kitchens in the caller's own cart, so this can't be used to probe
    // arbitrary kitchens.
    const { data: cart } = await supabase.from("carts").select("id, profile_id").eq("id", cartId).maybeSingle();
    if (!cart || cart.profile_id !== user.id) return json({ error: "Cart not found or not yours" }, 404);
    const { data: cartItems, error: itemsError } = await supabase.from("cart_items").select("menu_items(vendor_id)").eq("cart_id", cartId);
    if (itemsError) throw itemsError;
    const inCart = new Set((cartItems ?? []).map((i) => (i.menu_items as unknown as { vendor_id: string } | null)?.vendor_id));
    if (ids.some((id) => !inCart.has(id))) return json({ error: "One of these kitchens isn't in your cart anymore." }, 409);

    // Kitchen coordinates are private (§44): read with the service role.
    const { data: vendors, error: vendorsError } = await service
      .from("vendors")
      .select("id, lat, lng, region_id, regions(free_delivery_miles)")
      .in("id", ids);
    if (vendorsError) throw vendorsError;

    const regionIds = [...new Set((vendors ?? []).map((v) => v.region_id).filter((r): r is string => !!r))];
    const regionsWithDriver = new Set<string>();
    if (regionIds.length > 0) {
      const { data: drivers, error: driversError } = await service
        .from("vendor_delivery_profiles")
        .select("vendors!inner(region_id)")
        .eq("status", "delivery_active")
        .eq("on_duty", true)
        .is("vendors.deleted_at", null)
        .in("vendors.region_id", regionIds);
      if (driversError) throw driversError;
      for (const d of drivers ?? []) {
        const regionId = (d.vendors as unknown as { region_id: string | null } | null)?.region_id;
        if (regionId) regionsWithDriver.add(regionId);
      }
    }

    const mapboxToken = Deno.env.get("MAPBOX_TOKEN");
    const kitchens: Record<string, { freeDeliveryMiles: number | null; beyondFreeRadius: boolean | null; hasActiveDriver: boolean }> = {};
    await Promise.all(
      (vendors ?? []).map(async (v) => {
        const freeMiles = (v.regions as unknown as { free_delivery_miles: number } | null)?.free_delivery_miles ?? null;
        let beyond: boolean | null = null;
        if (customer && mapboxToken && freeMiles != null && v.lat != null && v.lng != null) {
          try {
            beyond = (await directMiles({ lat: v.lat, lng: v.lng }, customer, mapboxToken)) > Number(freeMiles);
          } catch {
            beyond = null; // Mapbox down: no badge rather than a wrong one.
          }
        }
        kitchens[v.id] = {
          freeDeliveryMiles: freeMiles == null ? null : Number(freeMiles),
          beyondFreeRadius: beyond,
          hasActiveDriver: !!v.region_id && regionsWithDriver.has(v.region_id),
        };
      })
    );
    return json({ kitchens });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
