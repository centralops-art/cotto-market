// Per-kitchen checkout pieces shared by bundle quote and bundle checkout
// (HANDOFF.md §40 step 4). The same checks checkout-create-payment-intent does
// for a single kitchen: prices are re-derived by the database from menu_items
// and the dish's options (repriceCart), the kitchen must be
// active and able to take Direct charges, and Stripe is re-read for
// charges_enabled.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type Stripe from "npm:stripe@17";
import type { WeekHours } from "./bundle-pricing.ts";

export interface KitchenItem {
  menu_item_id: string;
  quantity: number;
  unit_price_cents: number;
  name: string;
  /** The picks as the database resolved them (0089); copied to order_items. */
  customization: Record<string, unknown>;
}

export interface Kitchen {
  id: string;
  storefront_name: string;
  stripeAccount: string;
  lat: number;
  lng: number;
  hours: WeekHours;
  items: KitchenItem[];
  subtotalCents: number;
  platformFeeCents: number;
}

export class CheckoutError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
  }
}

/** Cart line columns checkout reads, after repriceCart. */
export const CART_LINE_SELECT =
  "id, menu_item_id, quantity, unit_price_cents, customization, menu_items(name, vendor_id, is_available, is_sold_out, deleted_at)";

interface CartLine {
  id: string;
  menu_item_id: string;
  quantity: number;
  unit_price_cents: number;
  customization: Record<string, unknown> | null;
  menu_items: { name: string; vendor_id: string; is_available: boolean; is_sold_out: boolean; deleted_at: string | null } | null;
}

/**
 * Re-prices the cart against the live menu (0089 reprice_cart), through the
 * caller's own client (RLS: own cart). Afterwards each line's unit_price_cents
 * is the dish price plus its option upcharges, set by the database's 0022/0089
 * trigger -- a client can't set it. Returns the lines whose choices no longer
 * work, with the reason.
 */
export async function repriceCart(supabase: SupabaseClient, cartId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc("reprice_cart", { p_cart_id: cartId });
  if (error) throw error;
  return new Map(((data ?? []) as { cart_item_id: string; problem: string }[]).map((r) => [r.cart_item_id, r.problem]));
}

/** Cart items for one kitchen, read through the caller's own client (RLS: own
 * cart) after repriceCart. */
export function kitchenItemsFromCart(rawCartItems: unknown[], vendorId: string, problems: Map<string, string>): KitchenItem[] {
  const kitchenItems = (rawCartItems as CartLine[]).filter((item) => item.menu_items?.vendor_id === vendorId);
  for (const item of kitchenItems) {
    const mi = item.menu_items;
    if (!mi || mi.deleted_at || !mi.is_available || mi.is_sold_out) {
      throw new CheckoutError("One of the items in your cart is no longer available. Please remove it and try again.", 409);
    }
    const problem = problems.get(item.id);
    if (problem) throw new CheckoutError(`${mi.name}: ${problem}`, 409, "choices_changed");
  }
  return kitchenItems.map((item) => ({
    menu_item_id: item.menu_item_id,
    quantity: item.quantity,
    unit_price_cents: item.unit_price_cents,
    name: item.menu_items!.name,
    customization: item.customization ?? {},
  }));
}

export async function prepareKitchen(
  service: SupabaseClient,
  stripe: Stripe,
  vendorId: string,
  items: KitchenItem[],
  defaultPlatformFeePct: number,
  regionId: string
): Promise<Kitchen> {
  if (items.length === 0) throw new CheckoutError("There's nothing from one of these kitchens in your cart.");
  for (const i of items) {
    if (!Number.isInteger(i.unit_price_cents) || !Number.isInteger(i.quantity) || i.quantity <= 0) {
      throw new Error(`Bad cart line for ${vendorId}`);
    }
  }

  const { data: vendor, error } = await service
    .from("vendors")
    .select(
      "id, storefront_name, status, region_id, platform_fee_pct, stripe_account_id, stripe_account_model, stripe_charges_enabled, stripe_tax_ready_at, lat, lng, hours"
    )
    .eq("id", vendorId)
    .maybeSingle();
  if (error) throw error;
  if (!vendor || vendor.status !== "active") {
    throw new CheckoutError(`${vendor?.storefront_name ?? "This kitchen"} is no longer available.`, 409);
  }
  if (vendor.region_id !== regionId) throw new CheckoutError(`${vendor.storefront_name} is outside this delivery region.`, 409);
  if (vendor.lat == null || vendor.lng == null) {
    throw new CheckoutError(`${vendor.storefront_name} can't take delivery orders yet.`, 409, "kitchen_not_ready");
  }

  const notReady = new CheckoutError(
    `${vendor.storefront_name} isn't set up to take payments yet. Please try again later.`,
    409,
    "kitchen_not_ready"
  );
  if (!vendor.stripe_account_id || vendor.stripe_account_model !== "full" || !vendor.stripe_tax_ready_at) throw notReady;
  const account = await stripe.accounts.retrieve(vendor.stripe_account_id);
  if (account.charges_enabled !== vendor.stripe_charges_enabled) {
    await service.from("vendors").update({ stripe_charges_enabled: account.charges_enabled }).eq("id", vendor.id);
  }
  if (!account.charges_enabled) throw notReady;

  const subtotalCents = items.reduce((sum, i) => sum + i.unit_price_cents * i.quantity, 0);
  const pct = Number(vendor.platform_fee_pct ?? defaultPlatformFeePct);
  return {
    id: vendor.id,
    storefront_name: vendor.storefront_name,
    stripeAccount: vendor.stripe_account_id,
    lat: vendor.lat,
    lng: vendor.lng,
    hours: vendor.hours as WeekHours,
    items,
    subtotalCents,
    platformFeeCents: Math.round(subtotalCents * (pct / 100)),
  };
}

/** Stripe Tax on the food only, on the cook's own account (§39). */
export async function calculateFoodTax(
  stripe: Stripe,
  kitchen: Kitchen,
  address: { line1: string; city: string; state: string; zip: string }
): Promise<{ taxCents: number; calculationId: string | null }> {
  const calc = await stripe.tax.calculations.create(
    {
      currency: "usd",
      line_items: [{ amount: kitchen.subtotalCents, reference: kitchen.id, tax_code: "txcd_40060003" }],
      customer_details: {
        address: { line1: address.line1, city: address.city, state: address.state, postal_code: address.zip, country: "US" },
        address_source: "shipping",
      },
    },
    { stripeAccount: kitchen.stripeAccount }
  );
  return { taxCents: calc.tax_amount_exclusive, calculationId: calc.id ?? null };
}

/** The customer's platform Stripe Customer, created once (same as single delivery checkout). */
export async function getOrCreatePlatformCustomer(
  service: SupabaseClient,
  stripe: Stripe,
  user: { id: string; email?: string | null },
  profile: { stripe_customer_id: string | null; full_name: string | null } | null
): Promise<string> {
  if (profile?.stripe_customer_id) return profile.stripe_customer_id;
  const customer = await stripe.customers.create(
    { email: user.email ?? undefined, name: profile?.full_name ?? undefined, metadata: { profile_id: user.id } },
    { idempotencyKey: `customer-${user.id}` }
  );
  const { data: claimed } = await service
    .from("profiles")
    .update({ stripe_customer_id: customer.id })
    .eq("id", user.id)
    .is("stripe_customer_id", null)
    .select("stripe_customer_id");
  if (claimed && claimed.length > 0) return customer.id;
  const { data: again } = await service.from("profiles").select("stripe_customer_id").eq("id", user.id).single();
  return again?.stripe_customer_id ?? customer.id;
}

export interface DeliveryAddress {
  line1: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  instructions?: string;
}

export function validAddress(addr: DeliveryAddress | undefined): addr is DeliveryAddress {
  return !!addr && !!addr.line1 && !!addr.city && !!addr.state && !!addr.zip &&
    typeof addr.lat === "number" && typeof addr.lng === "number" &&
    Number.isFinite(addr.lat) && Number.isFinite(addr.lng);
}
