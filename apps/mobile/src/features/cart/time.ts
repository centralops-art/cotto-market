import { DEFAULT_TIME_ZONE, todayInZone, zonedPartsOf } from "@cotto/shared";

/**
 * Times are shown in the kitchen's region's time zone (regions.time_zone,
 * HANDOFF §54 B step 3), so a slot means the same moment the kitchen sees.
 * When that zone isn't the phone's own, the zone is named ("6:15 PM EST").
 */

export const DAY_LABELS = ["Today", "Tomorrow"];

export type TimeZoneName = string | null | undefined;

const zoneOrDefault = (timeZone: TimeZoneName) => timeZone || DEFAULT_TIME_ZONE;

function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** " EST" when `timeZone` isn't the phone's zone, else "". */
export function zoneSuffix(date: Date, timeZone: TimeZoneName): string {
  const zone = zoneOrDefault(timeZone);
  if (zone === deviceTimeZone()) return "";
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  return name ? ` ${name}` : "";
}

/** "Times are in EST" for a picker, or null when it's the phone's zone. */
export function zoneNote(timeZone: TimeZoneName): string | null {
  const suffix = zoneSuffix(new Date(), timeZone).trim();
  return suffix ? `Times are in ${suffix}, the kitchen's time.` : null;
}

/** Today's date in the kitchen's zone. */
export function todayYMD(timeZone?: TimeZoneName) {
  return todayInZone(zoneOrDefault(timeZone));
}

export function addDaysYMD({ year, month, day }: { year: number; month: number; day: number }, offset: number) {
  const anchor = new Date(Date.UTC(year, month - 1, day + offset, 12));
  return { year: anchor.getUTCFullYear(), month: anchor.getUTCMonth() + 1, day: anchor.getUTCDate() };
}

/** "6:15 PM" in the kitchen's zone (no zone name: for lists of slots). */
export function formatClock(date: Date, timeZone?: TimeZoneName): string {
  const parts = zonedPartsOf(date, zoneOrDefault(timeZone));
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  return `${hour12}:${String(parts.minute).padStart(2, "0")} ${parts.hour < 12 ? "AM" : "PM"}`;
}

/** "Today 6:15 PM" / "Tomorrow 6:15 PM" / "Tue 6:15 PM", in the kitchen's zone (named if not the phone's). */
export function formatDayClock(date: Date, timeZone?: TimeZoneName): string {
  const zone = zoneOrDefault(timeZone);
  const today = todayYMD(zone);
  const ymd = todayInZone(zone, date);
  const sameDay = (o: number) => {
    const d = addDaysYMD(today, o);
    return d.year === ymd.year && d.month === ymd.month && d.day === ymd.day;
  };
  const day = sameDay(0)
    ? "Today"
    : sameDay(1)
      ? "Tomorrow"
      : new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(date);
  return `${day} ${formatClock(date, zone)}${zoneSuffix(date, zone)}`;
}

/** "Tue, Jan 6, 6:15 PM" in the kitchen's zone (named if not the phone's), for pickup times. */
export function formatDateTime(date: Date, timeZone?: TimeZoneName): string {
  const zone = zoneOrDefault(timeZone);
  const text = date.toLocaleString("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${text}${zoneSuffix(date, zone)}`;
}
