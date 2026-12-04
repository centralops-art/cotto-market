/**
 * Price breakdown returned by the `checkout-create-payment-intent` edge
 * function, shown on the checkout screen before the customer enters card
 * details. All amounts are integer cents.
 */
export interface CheckoutVendorBreakdown {
  vendorId: string;
  vendorName: string;
  fulfillment: "pickup" | "delivery";
  subtotalCents: number;
  deliveryFeeCents: number;
  /** One-way kitchen-to-customer driving distance in miles (0.1 mi precision); null for pickup. */
  deliveryMiles: number | null;
  taxCents: number;
}

export interface CheckoutBreakdown {
  vendors: CheckoutVendorBreakdown[];
  subtotalCents: number;
  deliveryFeeCents: number;
  taxCents: number;
  /** State retail delivery fee on Cotto's delivery charge (§54 B step 4); 0 when none or from an older server. */
  retailDeliveryFeeCents: number;
  /** "Colorado retail delivery fee", or null. */
  retailDeliveryFeeLabel: string | null;
  totalCents: number;
}

/** Optional retail delivery fee fields: missing or malformed means none. */
export function parseRetailDeliveryFee(b: Record<string, unknown>): { retailDeliveryFeeCents: number; retailDeliveryFeeLabel: string | null } {
  const cents = isCents(b.retailDeliveryFeeCents) ? b.retailDeliveryFeeCents : 0;
  const label = typeof b.retailDeliveryFeeLabel === "string" && b.retailDeliveryFeeLabel ? b.retailDeliveryFeeLabel : null;
  return { retailDeliveryFeeCents: cents, retailDeliveryFeeLabel: cents > 0 ? (label ?? "Retail delivery fee") : null };
}

function isCents(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parseVendor(value: unknown): CheckoutVendorBreakdown | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.vendorId !== "string" || typeof v.vendorName !== "string") return null;
  if (v.fulfillment !== "pickup" && v.fulfillment !== "delivery") return null;
  if (!isCents(v.subtotalCents) || !isCents(v.deliveryFeeCents) || !isCents(v.taxCents)) return null;
  // Distance is display-only, so a missing or malformed value just hides it
  // rather than rejecting the whole breakdown.
  const deliveryMiles =
    typeof v.deliveryMiles === "number" && Number.isFinite(v.deliveryMiles) && v.deliveryMiles >= 0
      ? v.deliveryMiles
      : null;
  return {
    vendorId: v.vendorId,
    vendorName: v.vendorName,
    fulfillment: v.fulfillment,
    subtotalCents: v.subtotalCents,
    deliveryFeeCents: v.deliveryFeeCents,
    deliveryMiles,
    taxCents: v.taxCents,
  };
}

/** Validates an unknown value as a breakdown; returns null if it doesn't match. */
export function parseCheckoutBreakdown(value: unknown): CheckoutBreakdown | null {
  if (!value || typeof value !== "object") return null;
  const b = value as Record<string, unknown>;
  if (!Array.isArray(b.vendors) || b.vendors.length === 0) return null;
  const vendors = b.vendors.map(parseVendor);
  if (vendors.some((v) => v === null)) return null;
  if (!isCents(b.subtotalCents) || !isCents(b.deliveryFeeCents) || !isCents(b.taxCents) || !isCents(b.totalCents)) {
    return null;
  }
  return {
    vendors: vendors as CheckoutVendorBreakdown[],
    subtotalCents: b.subtotalCents,
    deliveryFeeCents: b.deliveryFeeCents,
    taxCents: b.taxCents,
    ...parseRetailDeliveryFee(b),
    totalCents: b.totalCents,
  };
}

/** "3.2 mi", or "0.4 mi" for very short trips. */
export function formatDeliveryMiles(miles: number): string {
  return `${miles.toFixed(1)} mi`;
}

/** Parses the JSON string passed to the checkout screen as a route param. */
export function parseCheckoutBreakdownParam(param: string | undefined): CheckoutBreakdown | null {
  if (!param) return null;
  try {
    return parseCheckoutBreakdown(JSON.parse(param));
  } catch {
    return null;
  }
}

/**
 * Bundled delivery (HANDOFF.md §40): price breakdown returned by
 * `checkout-create-bundle`. One delivery fee for every kitchen in the bundle.
 */
export interface BundleBreakdown {
  kitchens: { vendorId: string; vendorName: string; orderId: string; subtotalCents: number; taxCents: number }[];
  delivery: {
    baseDeliveryFeeCents: number;
    distanceFeeCents: number;
    stopFeesCents: number;
    deliveryFeeCents: number;
    routeMiles: number;
    stopCount: number;
  };
  deliveryWindowAt: string;
  /** The bundle's region time zone (checkout-create-bundle, §54 B step 3); older servers omit it. */
  timeZone?: string;
  subtotalCents: number;
  taxCents: number;
  deliveryFeeCents: number;
  /** One state retail delivery fee for the bundle's delivery (§54 B step 4); 0 when none. */
  retailDeliveryFeeCents: number;
  retailDeliveryFeeLabel: string | null;
  totalCents: number;
}

export function parseBundleBreakdownParam(param: string | undefined): BundleBreakdown | null {
  if (!param) return null;
  try {
    const b = JSON.parse(param) as Record<string, unknown>;
    if (!Array.isArray(b.kitchens) || b.kitchens.length === 0 || !b.delivery || typeof b.deliveryWindowAt !== "string") return null;
    const kitchens = b.kitchens as Record<string, unknown>[];
    if (kitchens.some((k) => typeof k.vendorId !== "string" || typeof k.vendorName !== "string" || !isCents(k.subtotalCents) || !isCents(k.taxCents))) {
      return null;
    }
    const d = b.delivery as Record<string, unknown>;
    if (![d.baseDeliveryFeeCents, d.distanceFeeCents, d.stopFeesCents, d.deliveryFeeCents].every(isCents)) return null;
    if (typeof d.routeMiles !== "number" || typeof d.stopCount !== "number") return null;
    if (![b.subtotalCents, b.taxCents, b.deliveryFeeCents, b.totalCents].every(isCents)) return null;
    return { ...(b as unknown as BundleBreakdown), ...parseRetailDeliveryFee(b) };
  } catch {
    return null;
  }
}
