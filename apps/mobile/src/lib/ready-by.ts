/**
 * Scheduled delivery (HANDOFF.md §40): when the cook should have the food
 * ready for the driver, e.g. "Tue 6:15 PM" (Chicago time).
 */
export function formatReadyBy(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", hour: "numeric", minute: "2-digit" });
}
