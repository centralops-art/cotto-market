import type { WeekHours, Weekday } from "./storefront";

/**
 * Kitchen hours, pickup slots and delivery times are in the kitchen's region's
 * time zone (regions.time_zone, 0078; HANDOFF §54 B step 3). This is the
 * fallback when none is known: the original North Shore Chicago zone.
 */
export const DEFAULT_TIME_ZONE = "America/Chicago";

/** Reads the wall-clock weekday/hour/minute of an instant in a time zone. */
export function zonedPartsOf(
  date: Date,
  timeZone: string = DEFAULT_TIME_ZONE
): { weekday: Weekday; hour: number; minute: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    weekday: (parts.weekday as string).toLowerCase() as Weekday,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** America/Chicago wall-clock parts (kept for existing callers and tests). */
export function chicagoPartsOf(date: Date): { weekday: Weekday; hour: number; minute: number } {
  return zonedPartsOf(date, DEFAULT_TIME_ZONE);
}

/**
 * Converts a wall-clock date+time in a time zone into the UTC instant it
 * represents (DST-aware). One-iteration guess-and-correct: treat the wall
 * time as if it were already UTC, see what the zone shows for that instant,
 * then shift by the difference.
 */
export function zonedWallTimeToUTC(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string = DEFAULT_TIME_ZONE
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(guess).map((p) => [p.type, p.value]));
  const shownAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute)
  );
  const offsetMs = guess.getTime() - shownAsUtc;
  return new Date(guess.getTime() + offsetMs);
}

/** America/Chicago version (kept for existing callers and tests). */
export function chicagoWallTimeToUTC(year: number, month: number, day: number, hour: number, minute: number): Date {
  return zonedWallTimeToUTC(year, month, day, hour, minute, DEFAULT_TIME_ZONE);
}

/** Today's calendar date in a time zone. */
export function todayInZone(timeZone: string = DEFAULT_TIME_ZONE, now: Date = new Date()): { year: number; month: number; day: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

/**
 * Every 15-minute pickup slot within `hours` for the calendar date (year,
 * month, day) in `timeZone` (the kitchen's), excluding any slot that has
 * already passed relative to `now`.
 */
export function generatePickupSlots(
  hours: WeekHours,
  forDate: { year: number; month: number; day: number },
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIME_ZONE
): Date[] {
  // Noon UTC anchor is immune to any timezone shifting the calendar day.
  const anchor = new Date(Date.UTC(forDate.year, forDate.month - 1, forDate.day, 12));
  // WEEKDAYS is monday-first; getUTCDay() is sunday-first (0) -- map accordingly.
  const weekdayFromSunday: Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const actualWeekday = weekdayFromSunday[anchor.getUTCDay()]!;

  const dayHours = hours[actualWeekday];
  if (!dayHours || dayHours.closed) return [];

  const [openH, openM] = dayHours.open.split(":").map(Number) as [number, number];
  const [closeH, closeM] = dayHours.close.split(":").map(Number) as [number, number];
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;

  const slots: Date[] = [];
  for (let m = openMinutes; m <= closeMinutes; m += 15) {
    const hour = Math.floor(m / 60);
    const minute = m % 60;
    const slot = zonedWallTimeToUTC(forDate.year, forDate.month, forDate.day, hour, minute, timeZone);
    if (slot.getTime() > now.getTime()) slots.push(slot);
  }
  return slots;
}
