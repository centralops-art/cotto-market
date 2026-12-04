import { DEFAULT_TIME_ZONE, generatePickupSlots, zonedPartsOf } from "./pickup-slots";
import type { WeekHours } from "./storefront";

/**
 * Scheduled and bundled delivery (HANDOFF.md §40, founder 2026-12-01).
 *
 * - A scheduled delivery time is when the kitchen(s) should have the food
 *   ready for the driver. It is on a 15-minute step, at least 30 minutes out,
 *   and inside the hours of every kitchen it covers.
 * - Single deliveries default to ASAP but may pick a time; a bundle must.
 * - Bundles are filled in cart order until the next order would take the
 *   route past the region's limit; that order starts the next bundle. A
 *   group left with one order is a normal single delivery.
 *
 * The checkout edge function mirrors isValidDeliveryWindow and planBundles
 * (Deno can't import this file, §5).
 */

export const DELIVERY_WINDOW_LEAD_MINUTES = 30;
export const DELIVERY_WINDOW_STEP_MINUTES = 15;

/**
 * Delivery times on a calendar date in `timeZone` (the region's) that work
 * for every kitchen in `hoursList` (one entry for a single delivery, several
 * for a bundle; a bundle is always within one region, §50).
 */
export function generateDeliveryWindows(
  hoursList: WeekHours[],
  forDate: { year: number; month: number; day: number },
  now: Date = new Date(),
  leadMinutes: number = DELIVERY_WINDOW_LEAD_MINUTES,
  timeZone: string = DEFAULT_TIME_ZONE
): Date[] {
  if (hoursList.length === 0) return [];
  const earliest = now.getTime() + leadMinutes * 60_000;
  const [first, ...rest] = hoursList.map((hours) => generatePickupSlots(hours, forDate, now, timeZone));
  const others = rest.map((slots) => new Set(slots.map((s) => s.getTime())));
  return first!.filter((slot) => slot.getTime() >= earliest && others.every((set) => set.has(slot.getTime())));
}

export type DeliveryWindowCheck = { ok: true } | { ok: false; reason: string };

/**
 * Server-side check of a requested delivery time (mirrors
 * generateDeliveryWindows). Each kitchen's hours are read in its own
 * `timeZone` (its region's; Chicago if missing).
 */
export function isValidDeliveryWindow(
  hoursList: { name: string; hours: WeekHours; timeZone?: string | null }[],
  windowAt: Date,
  now: Date = new Date(),
  leadMinutes: number = DELIVERY_WINDOW_LEAD_MINUTES
): DeliveryWindowCheck {
  if (Number.isNaN(windowAt.getTime())) return { ok: false, reason: "Invalid delivery time" };
  if (windowAt.getUTCSeconds() !== 0 || windowAt.getUTCMilliseconds() !== 0) {
    return { ok: false, reason: "Delivery time must be on a 15-minute step" };
  }
  // US zones are whole hours off UTC, so the 15-minute step is the same in all.
  if (zonedPartsOf(windowAt).minute % DELIVERY_WINDOW_STEP_MINUTES !== 0) {
    return { ok: false, reason: "Delivery time must be on a 15-minute step" };
  }
  if (windowAt.getTime() < now.getTime() + leadMinutes * 60_000) {
    return { ok: false, reason: `Pick a delivery time at least ${leadMinutes} minutes from now` };
  }
  for (const { name, hours, timeZone } of hoursList) {
    const { weekday, hour, minute } = zonedPartsOf(windowAt, timeZone ?? DEFAULT_TIME_ZONE);
    const minutes = hour * 60 + minute;
    const day = hours[weekday];
    if (!day || day.closed) return { ok: false, reason: `${name} is closed that day` };
    const [openH, openM] = day.open.split(":").map(Number) as [number, number];
    const [closeH, closeM] = day.close.split(":").map(Number) as [number, number];
    if (minutes < openH * 60 + openM || minutes > closeH * 60 + closeM) {
      return { ok: false, reason: `${name} isn't open at that delivery time` };
    }
  }
  return { ok: true };
}

export interface BundleCandidate {
  id: string;
  /** One-way driving miles from this kitchen straight to the customer. */
  directMiles: number;
}

/** Billing order: farthest kitchen from the customer first (ties by id, so it's stable). */
export function orderStopsFarthestFirst<T extends BundleCandidate>(stops: T[]): T[] {
  return [...stops].sort((a, b) => b.directMiles - a.directMiles || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface PlannedBundle<T extends BundleCandidate> {
  /** Billing order, farthest first. */
  stops: T[];
  /** Route miles through `stops` in that order, then to the customer. */
  routeMiles: number;
}

/**
 * Splits the orders a customer opted into bundling (all for the same delivery
 * time, in cart order) into bundles under the route limit. `routeMilesFor`
 * returns the driving miles through the given stops in order, then to the
 * customer (one Mapbox Directions call on the server).
 */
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
