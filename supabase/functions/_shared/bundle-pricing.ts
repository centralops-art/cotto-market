// Bundled and scheduled delivery: pricing, delivery-time checks, bundle
// grouping and Mapbox distances for the edge functions (HANDOFF.md §40).
//
// MIRRORED from packages/shared/src/fees.ts (calculateBundleDeliveryFee,
// calculateDeliveryFeeCents, metersToMiles) and packages/shared/src/bundles.ts
// (isValidDeliveryWindow, orderStopsFarthestFirst, planBundles). Deno can't
// import those files (§5); keep the two in step, the shared copies have the
// tests.

export type Cents = number;

const METERS_PER_MILE = 1609.344;
export const DELIVERY_WINDOW_LEAD_MINUTES = 30;
export const DELIVERY_WINDOW_STEP_MINUTES = 15;
export const STRIPE_MIN_CHARGE_CENTS = 50;

export function metersToMiles(meters: number): number {
  if (meters < 0) throw new Error(`distance must be >= 0, got ${meters}`);
  return meters / METERS_PER_MILE;
}

export interface FeeRegion {
  base_delivery_fee_cents: number;
  per_mile_fee_cents: number;
  free_delivery_miles: number;
  stop_fee_cents: number;
}

export function calculateDeliveryFeeCents(region: FeeRegion, oneWayMiles: number): Cents {
  if (oneWayMiles < 0) throw new Error(`oneWayMiles must be >= 0, got ${oneWayMiles}`);
  const billableMiles = Math.max(0, oneWayMiles - Number(region.free_delivery_miles));
  return region.base_delivery_fee_cents + Math.round(billableMiles * region.per_mile_fee_cents);
}

export interface BundleFeeBreakdown {
  baseDeliveryFeeCents: Cents;
  firstStopBillableMiles: number;
  extraRouteMiles: number;
  distanceFeeCents: Cents;
  stopFeesCents: Cents;
  deliveryFeeCents: Cents;
}

export function calculateBundleDeliveryFee(
  region: FeeRegion,
  route: { routeMiles: number; firstStopDirectMiles: number; stopCount: number }
): BundleFeeBreakdown {
  if (route.routeMiles < 0 || route.firstStopDirectMiles < 0) throw new Error("route miles must be >= 0");
  if (!Number.isInteger(route.stopCount) || route.stopCount < 1) throw new Error("stopCount must be a positive integer");
  const firstStopBillableMiles = Math.max(0, route.firstStopDirectMiles - Number(region.free_delivery_miles));
  const extraRouteMiles = Math.max(0, route.routeMiles - route.firstStopDirectMiles);
  const distanceFeeCents = Math.round((firstStopBillableMiles + extraRouteMiles) * region.per_mile_fee_cents);
  const stopFeesCents = region.stop_fee_cents * (route.stopCount - 1);
  return {
    baseDeliveryFeeCents: region.base_delivery_fee_cents,
    firstStopBillableMiles,
    extraRouteMiles,
    distanceFeeCents,
    stopFeesCents,
    deliveryFeeCents: region.base_delivery_fee_cents + distanceFeeCents + stopFeesCents,
  };
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
type DayHours = { closed: boolean; open: string; close: string };
export type WeekHours = Record<string, DayHours>;

/** Used when a region's time zone is missing (every region has one since 0078). */
export const DEFAULT_TIME_ZONE = "America/Chicago";

/** Wall-clock weekday/hour/minute of an instant in a time zone (a region's). */
export function zonedParts(date: Date, timeZone: string = DEFAULT_TIME_ZONE) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const weekday = (parts.weekday as string).toLowerCase() as (typeof WEEKDAYS)[number];
  return { weekday, hour: Number(parts.hour), minute: Number(parts.minute) };
}

export type DeliveryWindowCheck = { ok: true } | { ok: false; reason: string };

/** Each kitchen's hours are read in its own region's time zone (HANDOFF §54 B step 3). */
export function isValidDeliveryWindow(
  kitchens: { name: string; hours: WeekHours; timeZone?: string | null }[],
  windowAt: Date,
  now: Date = new Date(),
  leadMinutes: number = DELIVERY_WINDOW_LEAD_MINUTES
): DeliveryWindowCheck {
  if (Number.isNaN(windowAt.getTime())) return { ok: false, reason: "Invalid delivery time" };
  if (windowAt.getUTCSeconds() !== 0 || windowAt.getUTCMilliseconds() !== 0) {
    return { ok: false, reason: "Delivery time must be on a 15-minute step" };
  }
  // US zones are whole hours off UTC, so the 15-minute step is the same in all.
  if (zonedParts(windowAt).minute % DELIVERY_WINDOW_STEP_MINUTES !== 0) {
    return { ok: false, reason: "Delivery time must be on a 15-minute step" };
  }
  if (windowAt.getTime() < now.getTime() + leadMinutes * 60_000) {
    return { ok: false, reason: `Pick a delivery time at least ${leadMinutes} minutes from now` };
  }
  for (const { name, hours, timeZone } of kitchens) {
    const { weekday, hour, minute } = zonedParts(windowAt, timeZone ?? DEFAULT_TIME_ZONE);
    const minutes = hour * 60 + minute;
    const day = hours?.[weekday];
    if (!day || day.closed) return { ok: false, reason: `${name} is closed that day` };
    const [openH, openM] = day.open.split(":").map(Number);
    const [closeH, closeM] = day.close.split(":").map(Number);
    if (minutes < openH * 60 + openM || minutes > closeH * 60 + closeM) {
      return { ok: false, reason: `${name} isn't open at that delivery time` };
    }
  }
  return { ok: true };
}

export interface BundleCandidate {
  id: string;
  directMiles: number;
}

export function orderStopsFarthestFirst<T extends BundleCandidate>(stops: T[]): T[] {
  return [...stops].sort((a, b) => b.directMiles - a.directMiles || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface PlannedBundle<T extends BundleCandidate> {
  stops: T[];
  routeMiles: number;
}

export async function planBundles<T extends BundleCandidate>(
  orders: T[],
  routeMilesFor: (orderedStops: T[]) => number | Promise<number>,
  maxRouteMiles: number
): Promise<{ bundles: PlannedBundle<T>[]; singles: T[] }> {
  if (!(maxRouteMiles > 0)) throw new Error(`maxRouteMiles must be > 0, got ${maxRouteMiles}`);
  const bundles: PlannedBundle<T>[] = [];
  const singles: T[] = [];
  let current: T[] = [];
  let currentMiles = 0;
  const flush = () => {
    if (current.length >= 2) bundles.push({ stops: current, routeMiles: currentMiles });
    else singles.push(...current);
  };
  for (const order of orders) {
    if (current.length > 0) {
      const candidate = orderStopsFarthestFirst([...current, order]);
      const miles = await routeMilesFor(candidate);
      if (miles <= maxRouteMiles) {
        current = candidate;
        currentMiles = miles;
        continue;
      }
      flush();
    }
    current = [order];
    currentMiles = order.directMiles;
  }
  flush();
  return { bundles, singles };
}

// ---------------------------------------------------------------------------
// Mapbox Directions (driving). One-way, the same source single deliveries use.
// ---------------------------------------------------------------------------

export interface Point {
  lat: number;
  lng: number;
}

async function drivingMiles(points: Point[], mapboxToken: string): Promise<number> {
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?access_token=${mapboxToken}&overview=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Mapbox Directions error (${res.status})`);
  const body = await res.json();
  const meters = body.routes?.[0]?.distance;
  if (typeof meters !== "number") throw new Error("Mapbox Directions returned no route");
  return metersToMiles(meters);
}

/** Kitchen straight to the customer. */
export function directMiles(kitchen: Point, customer: Point, mapboxToken: string): Promise<number> {
  return drivingMiles([kitchen, customer], mapboxToken);
}

/** Through the kitchens in the given order, then to the customer (no reordering). */
export function routeMiles(kitchens: Point[], customer: Point, mapboxToken: string): Promise<number> {
  if (kitchens.length === 0) throw new Error("routeMiles needs at least one kitchen");
  return drivingMiles([...kitchens, customer], mapboxToken);
}
