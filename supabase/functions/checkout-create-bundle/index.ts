// Starts checkout for ONE delivery bundle (HANDOFF.md §40 step 4): several
// kitchens, one driver, one delivery fee. Card entered once:
//   1. This function re-prices the route server-side, writes the bundle and
//      one pending order + suborder per kitchen, and creates ONE manual-capture
//      PaymentIntent on the platform for the bundle's delivery fee (saving the
//      card on the customer's platform Customer).
//   2. The app confirms it with PaymentSheet (platform account).
//   3. checkout-complete { bundleId } charges each kitchen's food on that
//      cook's account with the saved card, drops any kitchen whose charge
//      fails, re-prices, and captures (see _shared/bundle-checkout.ts).
//
// Request: { cartId, vendorIds, windowAt, deliveryAddress, checkoutVersion: 3 }
//   vendorIds: the kitchens of one bundle from checkout-quote-bundle.
// Response: { mode: "bundle", clientSecret, bundleId, orderIds, breakdown }
//
// Requires STRIPE_SECRET_KEY and MAPBOX_TOKEN.
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";
import { corsHeaders } from "../_shared/cors.ts";
import {
  calculateBundleDeliveryFee,
  directMiles,
  isValidDeliveryWindow,
  orderStopsFarthestFirst,
  routeMiles,
  STRIPE_MIN_CHARGE_CENTS,
} from "../_shared/bundle-pricing.ts";
import {
  calculateFoodTax,
  CART_LINE_SELECT,
  CheckoutError,
  type DeliveryAddress,
  getOrCreatePlatformCustomer,
  kitchenItemsFromCart,
  prepareKitchen,
  repriceCart,
  validAddress,
} from "../_shared/checkout-kitchen.ts";
import { clearStaleCheckouts } from "../_shared/stale-checkout.ts";
import { loadRetailDeliveryFee } from "../_shared/retail-delivery-fee.ts";
import { storedDeliveryAddress } from "../_shared/delivery-address.ts";

const MAX_KITCHENS = 20; // Mapbox Directions takes at most 25 waypoints.

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const { cartId, vendorIds, windowAt, deliveryAddress } = (await req.json()) as {
      cartId?: string;
      vendorIds?: string[];
      windowAt?: string;
      deliveryAddress?: DeliveryAddress;
      checkoutVersion?: number;
    };
    if (!cartId || !Array.isArray(vendorIds) || !windowAt) return json({ error: "cartId, vendorIds and windowAt are required" }, 400);
    if (!validAddress(deliveryAddress)) return json({ error: "Confirm the delivery address first." }, 400);
    const ids = [...new Set(vendorIds)];
    if (ids.length !== vendorIds.length) return json({ error: "Each kitchen can only be listed once" }, 400);
    if (ids.length < 2) return json({ error: "A bundle needs at least two kitchens." }, 400);
    if (ids.length > MAX_KITCHENS) return json({ error: `Bundle at most ${MAX_KITCHENS} kitchens` }, 400);

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    const mapboxToken = Deno.env.get("MAPBOX_TOKEN");
    if (!stripeKey) return json({ error: "Stripe isn't configured yet -- set STRIPE_SECRET_KEY." }, 503);
    if (!mapboxToken) return json({ error: "Mapbox isn't configured yet -- set MAPBOX_TOKEN." }, 503);
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401);

    const { data: callerProfile } = await service
      .from("profiles")
      .select("status, stripe_customer_id, full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (callerProfile?.status === "suspended") {
      return json({ error: "Your account has been suspended. Contact support if you believe this is a mistake." }, 403);
    }
    if (callerProfile?.status === "deleted") return json({ error: "This account has been deleted." }, 403);

    const { data: cart } = await supabase.from("carts").select("id, profile_id, status").eq("id", cartId).maybeSingle();
    if (!cart || cart.profile_id !== user.id) return json({ error: "Cart not found or not yours" }, 404);
    if (cart.status !== "open") return json({ error: "This cart has already been checked out." }, 400);

    const stale = await clearStaleCheckouts(service, stripe, cartId);
    if (stale) return json({ error: stale.error }, stale.status);

    // Line prices are set by the database (dish + option upcharges, 0089) and
    // re-derived from the live menu by repriceCart, via the caller's own
    // client so RLS limits it to their cart.
    const problems = await repriceCart(supabase, cartId);
    const { data: rawCartItems, error: itemsError } = await supabase
      .from("cart_items")
      .select(CART_LINE_SELECT)
      .eq("cart_id", cartId);
    if (itemsError) throw itemsError;

    // A bundle is one driver's route, so every kitchen in it must share a
    // region (§50); that region's settings price it. prepareKitchen below
    // re-checks each kitchen against it.
    const { data: kitchenRegions, error: kitchenRegionsError } = await service.from("vendors").select("region_id").in("id", ids);
    if (kitchenRegionsError) throw kitchenRegionsError;
    const regionIds = [...new Set((kitchenRegions ?? []).map((v) => v.region_id))];
    if (regionIds.length !== 1 || !regionIds[0]) {
      return json(
        { error: "These kitchens are in different delivery regions, so they can't share a delivery. Refresh your cart.", code: "mixed_regions" },
        409
      );
    }
    const { data: region, error: regionError } = await service.from("regions").select("*").eq("id", regionIds[0]).single();
    if (regionError || !region) throw regionError ?? new Error(`Region ${regionIds[0]} not found`);
    const { data: settings, error: settingsError } = await service
      .from("system_settings")
      .select("default_platform_fee_pct")
      .eq("id", 1)
      .single();
    if (settingsError || !settings) throw settingsError ?? new Error("system_settings not found");

    const kitchens = await Promise.all(
      ids.map((id) =>
        prepareKitchen(service, stripe, id, kitchenItemsFromCart(rawCartItems ?? [], id, problems), Number(settings.default_platform_fee_pct), region.id)
      )
    );

    const window = new Date(windowAt);
    const windowCheck = isValidDeliveryWindow(
      kitchens.map((k) => ({ name: k.storefront_name, hours: k.hours, timeZone: region.time_zone })),
      window
    );
    if (!windowCheck.ok) return json({ error: windowCheck.reason, code: "bad_delivery_time" }, 400);

    // Route, re-priced here (never trust the quote): farthest kitchen first.
    const customer = { lat: deliveryAddress.lat, lng: deliveryAddress.lng };
    const withMiles = await Promise.all(
      kitchens.map(async (k) => ({ ...k, directMiles: await directMiles({ lat: k.lat, lng: k.lng }, customer, mapboxToken) }))
    );
    const stops = orderStopsFarthestFirst(withMiles);
    const route = await routeMiles(stops.map((s) => ({ lat: s.lat, lng: s.lng })), customer, mapboxToken);
    const maxRouteMiles = Number(region.max_bundle_route_miles);
    if (route > maxRouteMiles) {
      return json(
        { error: `This route is ${route.toFixed(1)} miles, over the ${maxRouteMiles}-mile bundle limit. Refresh your cart.`, code: "route_too_long" },
        409
      );
    }
    const fee = calculateBundleDeliveryFee(region, { routeMiles: route, firstStopDirectMiles: stops[0].directMiles, stopCount: stops.length });
    if (fee.deliveryFeeCents < STRIPE_MIN_CHARGE_CENTS) {
      throw new Error(`Bundle delivery fee ${fee.deliveryFeeCents}c is below Stripe's minimum charge; check the region's base delivery fee.`);
    }

    const taxes = await Promise.all(stops.map((s) => calculateFoodTax(stripe, s, deliveryAddress)));
    for (let i = 0; i < stops.length; i++) {
      if (stops[i].subtotalCents + taxes[i].taxCents < STRIPE_MIN_CHARGE_CENTS) {
        return json({ error: `The minimum order from ${stops[i].storefront_name} is $0.50.` }, 400);
      }
    }

    // State retail delivery fee (§54 B step 4): one per delivery, so once on
    // the bundle, on the whole bundle's food. Not part of delivery_fee_cents
    // (re-pricing and the driver's split never include it).
    const rdf = await loadRetailDeliveryFee(
      service,
      deliveryAddress.state,
      {
        subtotalCents: stops.reduce((sum, k) => sum + k.subtotalCents, 0),
        taxCents: taxes.reduce((sum, t) => sum + t.taxCents, 0),
      },
      window
    );

    // Known fields plus the optional unit line (HANDOFF.md §58 group 5).
    const address = storedDeliveryAddress(deliveryAddress);

    const { data: bundle, error: bundleError } = await service
      .from("delivery_bundles")
      .insert({
        customer_profile_id: user.id,
        region_id: region.id,
        cart_id: cartId,
        status: "pending_payment",
        delivery_window_at: window.toISOString(),
        delivery_address: address,
        delivery_lat: address.lat,
        delivery_lng: address.lng,
        delivery_instructions: address.instructions ?? null,
        route_miles: route,
        first_stop_direct_miles: stops[0].directMiles,
        base_delivery_fee_cents: region.base_delivery_fee_cents,
        per_mile_fee_cents: region.per_mile_fee_cents,
        free_delivery_miles: region.free_delivery_miles,
        stop_fee_cents: region.stop_fee_cents,
        max_bundle_route_miles: region.max_bundle_route_miles,
        distance_fee_cents: fee.distanceFeeCents,
        stop_fees_cents: fee.stopFeesCents,
        delivery_fee_cents: fee.deliveryFeeCents,
        retail_delivery_fee_cents: rdf.cents,
        retail_delivery_fee_state: rdf.state,
      })
      .select("id")
      .single();
    if (bundleError) {
      if (bundleError.code === "23505") return json({ error: "A checkout is already in progress for this cart. Please try again in a moment." }, 409);
      throw bundleError;
    }

    const orderIds: string[] = [];
    for (let i = 0; i < stops.length; i++) {
      const k = stops[i];
      const tax = taxes[i];
      // cart_id stays null: 0027 allows one pending order per cart, so the
      // bundle carries the cart (0073).
      const { data: order, error: orderError } = await service
        .from("orders")
        .insert({
          customer_profile_id: user.id,
          region_id: region.id,
          subtotal_cents: k.subtotalCents,
          delivery_fee_cents: 0,
          tax_cents: tax.taxCents,
          platform_fee_cents: k.platformFeeCents,
          total_cents: k.subtotalCents + tax.taxCents,
          status: "pending_payment",
        })
        .select("id")
        .single();
      if (orderError || !order) throw orderError ?? new Error("Failed to create order");
      orderIds.push(order.id);

      const { data: suborder, error: suborderError } = await service
        .from("vendor_suborders")
        .insert({
          order_id: order.id,
          vendor_id: k.id,
          fulfillment: "delivery",
          delivery_address: address,
          delivery_lat: address.lat,
          delivery_lng: address.lng,
          delivery_instructions: address.instructions ?? null,
          delivery_window_at: window.toISOString(),
          delivery_bundle_id: bundle.id,
          bundle_stop_index: i + 1,
          subtotal_cents: k.subtotalCents,
          // The bundle holds the delivery fee (§40).
          delivery_fee_cents: 0,
          platform_fee_cents: k.platformFeeCents,
          vendor_payout_cents: k.subtotalCents - k.platformFeeCents,
          tax_cents: tax.taxCents,
          stripe_tax_calculation_id: tax.calculationId,
          charge_model: "direct",
          stripe_account_id: k.stripeAccount,
          status: "received",
        })
        .select("id")
        .single();
      if (suborderError || !suborder) throw suborderError ?? new Error("Failed to create suborder");

      const { error: orderItemsError } = await service.from("order_items").insert(
        k.items.map((item) => ({
          vendor_suborder_id: suborder.id,
          menu_item_id: item.menu_item_id,
          name_snapshot: item.name,
          unit_price_cents: item.unit_price_cents,
          quantity: item.quantity,
          customization: item.customization,
        }))
      );
      if (orderItemsError) throw orderItemsError;
    }

    const customerId = await getOrCreatePlatformCustomer(service, stripe, user, callerProfile ?? null);
    const deliveryPi = await stripe.paymentIntents.create(
      {
        amount: fee.deliveryFeeCents + rdf.cents,
        currency: "usd",
        customer: customerId,
        capture_method: "manual",
        setup_future_usage: "on_session",
        payment_method_types: ["card"],
        metadata: { delivery_bundle_id: bundle.id, charge_model: "direct", kind: "delivery_bundle" },
        description: `Cotto bundled delivery ${bundle.id}`,
      },
      { idempotencyKey: `bundle-delivery-pi-${bundle.id}` }
    );
    await service.from("delivery_bundles").update({ delivery_payment_intent_id: deliveryPi.id }).eq("id", bundle.id);

    const foodCents = stops.reduce((sum, k, i) => sum + k.subtotalCents + taxes[i].taxCents, 0);
    return json({
      mode: "bundle",
      clientSecret: deliveryPi.client_secret,
      bundleId: bundle.id,
      orderIds,
      breakdown: {
        kitchens: stops.map((k, i) => ({
          vendorId: k.id,
          vendorName: k.storefront_name,
          orderId: orderIds[i],
          subtotalCents: k.subtotalCents,
          taxCents: taxes[i].taxCents,
          directMiles: Math.round(k.directMiles * 10) / 10,
        })),
        delivery: { ...fee, routeMiles: Math.round(route * 10) / 10, stopCount: stops.length },
        deliveryWindowAt: window.toISOString(),
        // Region time zone for showing the time (§54 B step 3); app builds before it ignore it.
        timeZone: region.time_zone,
        subtotalCents: stops.reduce((sum, k) => sum + k.subtotalCents, 0),
        taxCents: taxes.reduce((sum, t) => sum + t.taxCents, 0),
        deliveryFeeCents: fee.deliveryFeeCents,
        // New in §54 B step 4; older app builds ignore these.
        retailDeliveryFeeCents: rdf.cents,
        retailDeliveryFeeLabel: rdf.label,
        totalCents: foodCents + fee.deliveryFeeCents + rdf.cents,
      },
    });
  } catch (err) {
    if (err instanceof CheckoutError) {
      return new Response(JSON.stringify({ error: err.message, code: err.code }), {
        status: err.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    return json({ error: (err as Error).message }, 500);
  }
});
