import { addCents, assertIsCents, percentOfCents, type Cents } from "./money";

export interface RegionFeeConfig {
  baseDeliveryFeeCents: Cents;
  perMileFeeCents: Cents;
  deliveryPayoutSplitPct: number;
  freeDeliveryMiles: number;
}

const METERS_PER_MILE = 1609.344;

/**
 * Converts a one-way Mapbox Directions distance (meters, cooking_vendor -> customer)
 * into the one-way miles the delivery fee is priced on. Billed one-way, not
 * round-trip -- founder decision 2026-08-13, see fees.test.ts and migration 0054.
 */
export function metersToMiles(oneWayDistanceMeters: number): number {
  if (oneWayDistanceMeters < 0) {
    throw new Error(`oneWayDistanceMeters must be >= 0, got ${oneWayDistanceMeters}`);
  }
  return oneWayDistanceMeters / METERS_PER_MILE;
}

/**
 * Subtotal for a single vendor's suborder: sum of unit_price_cents * quantity.
 */
export function calculateSubtotalCents(lines: { unitPriceCents: Cents; quantity: number }[]): Cents {
  return lines.reduce((sum, line) => {
    assertIsCents(line.unitPriceCents, "unitPriceCents");
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error(`quantity must be a positive integer, got ${line.quantity}`);
    }
    return sum + line.unitPriceCents * line.quantity;
  }, 0);
}

/**
 * Delivery fee = base + (billable miles * per-mile fee), rounded to the nearest
 * cent. Billable miles is one-way distance minus the region's free-mile
 * radius, clamped to 0 (a trip entirely within the free radius costs just the
 * base fee). Snapshotted onto the suborder at checkout time.
 */
export function calculateDeliveryFeeCents(
  region: Pick<RegionFeeConfig, "baseDeliveryFeeCents" | "perMileFeeCents" | "freeDeliveryMiles">,
  oneWayMiles: number
): Cents {
  if (oneWayMiles < 0) {
    throw new Error(`oneWayMiles must be >= 0, got ${oneWayMiles}`);
  }
  assertIsCents(region.baseDeliveryFeeCents, "region.baseDeliveryFeeCents");
  assertIsCents(region.perMileFeeCents, "region.perMileFeeCents");
  if (region.freeDeliveryMiles < 0) {
    throw new Error(`region.freeDeliveryMiles must be >= 0, got ${region.freeDeliveryMiles}`);
  }
  const billableMiles = Math.max(0, oneWayMiles - region.freeDeliveryMiles);
  return addCents(region.baseDeliveryFeeCents, Math.round(billableMiles * region.perMileFeeCents));
}

export interface BundleFeeConfig
  extends Pick<RegionFeeConfig, "baseDeliveryFeeCents" | "perMileFeeCents" | "freeDeliveryMiles"> {
  /** Added for each stop after the first (regions.stop_fee_cents). */
  stopFeeCents: Cents;
}

export interface BundleRoute {
  /** One-way miles of the whole billing route: farthest kitchen -> closer kitchens -> customer. */
  routeMiles: number;
  /** One-way miles straight from the farthest kitchen (stop 1) to the customer. */
  firstStopDirectMiles: number;
  /** Kitchens in the bundle (>= 1). */
  stopCount: number;
}

export interface BundleFeeBreakdown {
  baseDeliveryFeeCents: Cents;
  /** Stop 1's direct miles beyond the free radius. */
  firstStopBillableMiles: number;
  /** Miles the other stops add to the route; never free. */
  extraRouteMiles: number;
  /** (firstStopBillableMiles + extraRouteMiles) * per-mile, rounded once. */
  distanceFeeCents: Cents;
  stopFeesCents: Cents;
  deliveryFeeCents: Cents;
}

/**
 * Bundled delivery fee (HANDOFF.md §40, founder 2026-12-01). The free radius
 * only applies to the farthest kitchen's direct trip to the customer, so a
 * bundle never gets free long-distance miles:
 *
 *   base
 *   + max(0, farthest kitchen's direct miles - free radius) * per-mile
 *   + (route miles - that direct distance) * per-mile
 *   + stop fee * (stops - 1)
 *
 * A one-stop "bundle" (route = direct) costs exactly calculateDeliveryFeeCents.
 * Mirrored in the checkout edge function (Deno can't import this file, §5).
 */
export function calculateBundleDeliveryFee(region: BundleFeeConfig, route: BundleRoute): BundleFeeBreakdown {
  assertIsCents(region.baseDeliveryFeeCents, "region.baseDeliveryFeeCents");
  assertIsCents(region.perMileFeeCents, "region.perMileFeeCents");
  assertIsCents(region.stopFeeCents, "region.stopFeeCents");
  if (region.freeDeliveryMiles < 0) {
    throw new Error(`region.freeDeliveryMiles must be >= 0, got ${region.freeDeliveryMiles}`);
  }
  if (route.routeMiles < 0 || route.firstStopDirectMiles < 0) {
    throw new Error(`route miles must be >= 0, got route ${route.routeMiles}, direct ${route.firstStopDirectMiles}`);
  }
  if (!Number.isInteger(route.stopCount) || route.stopCount < 1) {
    throw new Error(`stopCount must be a positive integer, got ${route.stopCount}`);
  }

  const firstStopBillableMiles = Math.max(0, route.firstStopDirectMiles - region.freeDeliveryMiles);
  // Driving routes can come back a hair shorter than the direct leg; never negative.
  const extraRouteMiles = Math.max(0, route.routeMiles - route.firstStopDirectMiles);
  const distanceFeeCents = Math.round((firstStopBillableMiles + extraRouteMiles) * region.perMileFeeCents);
  const stopFeesCents = region.stopFeeCents * (route.stopCount - 1);

  return {
    baseDeliveryFeeCents: region.baseDeliveryFeeCents,
    firstStopBillableMiles,
    extraRouteMiles,
    distanceFeeCents,
    stopFeesCents,
    deliveryFeeCents: addCents(region.baseDeliveryFeeCents, distanceFeeCents, stopFeesCents),
  };
}

/**
 * Cook platform fee = subtotal * effective platform fee pct (vendor override or region/system default).
 */
export function calculatePlatformFeeCents(subtotalCents: Cents, platformFeePct: number): Cents {
  return percentOfCents(subtotalCents, platformFeePct);
}

export interface DeliverySplit {
  driverPayoutCents: Cents;
  cottoDeliveryFeeCents: Cents;
}

/**
 * The ONLY place in the codebase that computes the driver/Cotto delivery payout split.
 * Must be called at claim time using the region's CURRENT delivery_payout_split_pct
 * (not the value at checkout) -- the split is authoritative as of the moment of claim.
 */
export function calculateDeliverySplit(
  deliveryFeeCents: Cents,
  deliveryPayoutSplitPct: number
): DeliverySplit {
  assertIsCents(deliveryFeeCents, "deliveryFeeCents");
  if (deliveryPayoutSplitPct < 0 || deliveryPayoutSplitPct > 100) {
    throw new Error(`deliveryPayoutSplitPct must be between 0 and 100, got ${deliveryPayoutSplitPct}`);
  }
  const driverPayoutCents = percentOfCents(deliveryFeeCents, deliveryPayoutSplitPct);
  const cottoDeliveryFeeCents = deliveryFeeCents - driverPayoutCents;
  return { driverPayoutCents, cottoDeliveryFeeCents };
}
