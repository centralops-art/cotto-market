// US states for the multi-state framework (HANDOFF.md §54 B, step 6).
// The `states` table (0077) holds each state's settings; the database rules
// (0078) handle placement when a state opens or closes.

/** Time zones offered in the state and region forms. The database accepts any
 * name Postgres knows (check_time_zone); these cover the US. */
export const US_TIME_ZONES = [
  "America/New_York",
  "America/Detroit",
  "America/Indiana/Indianapolis",
  "America/Kentucky/Louisville",
  "America/Chicago",
  "America/Indiana/Knox",
  "America/Menominee",
  "America/North_Dakota/Center",
  "America/Denver",
  "America/Boise",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "America/Juneau",
  "Pacific/Honolulu",
] as const;

/** "America/New_York (EST)" style label, using the zone's current abbreviation. */
export function timeZoneLabel(zone: string): string {
  try {
    const abbr = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    return abbr ? `${zone} (${abbr})` : zone;
  } catch {
    return zone;
  }
}

export const RDF_RULES = [
  { value: "none", label: "Every delivery" },
  { value: "food", label: "Food deliveries are exempt (Minnesota style)" },
  { value: "all_items_exempt", label: "Exempt when every item is tax exempt (Colorado style)" },
] as const;

/** Why a waitlisted kitchen is waiting: its state isn't open, or no active region has its ZIP. */
export function waitlistReason(
  vendor: { state: string | null; zip: string | null },
  states: Map<string, { name: string; is_open: boolean }>
): string {
  const code = (vendor.state ?? "").trim().toUpperCase();
  const state = states.get(code);
  if (state && !state.is_open) return `${state.name} isn't open`;
  if (code && !state) return `"${vendor.state}" isn't a US state`;
  return vendor.zip ? `ZIP ${vendor.zip} isn't in an active region` : "No address yet";
}
