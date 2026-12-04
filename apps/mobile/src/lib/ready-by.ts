import { DEFAULT_TIME_ZONE } from "@cotto/shared";
import { zoneSuffix, type TimeZoneName } from "../features/cart/time";

/**
 * Scheduled delivery (HANDOFF.md §40): when the cook should have the food
 * ready for the driver, e.g. "Tue 6:15 PM", in the kitchen's region's time
 * zone (named if it isn't the phone's; §54 B step 3).
 */
export function formatReadyBy(iso: string, timeZone?: TimeZoneName): string {
  const zone = timeZone || DEFAULT_TIME_ZONE;
  const date = new Date(iso);
  const text = date.toLocaleString("en-US", { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit" });
  return `${text}${zoneSuffix(date, zone)}`;
}
