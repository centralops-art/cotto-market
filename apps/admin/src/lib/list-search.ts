// Search and filter helpers for the Vendors and Customers lists
// (HANDOFF.md §58 group 2). Both lists are filtered in memory after one
// fetch: they're small, customer emails live in auth.users (not a column we
// can query with the rest), and phone numbers need matching by digits.

/** One search box value from the query string, trimmed and lower-cased. */
export function normalizeQuery(q: string | string[] | undefined): string {
  const value = Array.isArray(q) ? q[0] : q;
  return (value ?? "").trim().toLowerCase();
}

/**
 * True when every word of `query` appears in at least one of `fields`
 * (case-insensitive). Phone fields match on digits only, so "847 555" and
 * "(847) 555-" both find "+18475551234". An empty query matches everything.
 */
export function matchesSearch(
  query: string,
  fields: { text?: (string | null | undefined)[]; phones?: (string | null | undefined)[] }
): boolean {
  if (!query) return true;
  const text = (fields.text ?? []).filter(Boolean).map((t) => (t as string).toLowerCase());
  const phoneDigits = (fields.phones ?? []).filter(Boolean).map((p) => (p as string).replace(/\D/g, ""));
  const allDigits = query.replace(/\D/g, "");
  // A query that is mostly a phone number ("(847) 555-12") is matched as one
  // run of digits, not as separate words.
  if (allDigits.length >= 3 && /^[\d\s()+.-]+$/.test(query)) {
    if (phoneDigits.some((p) => p.includes(allDigits))) return true;
    return text.some((t) => t.includes(query));
  }
  return query.split(/\s+/).every((word) => {
    if (text.some((t) => t.includes(word))) return true;
    const digits = word.replace(/\D/g, "");
    return digits.length >= 3 && phoneDigits.some((p) => p.includes(digits));
  });
}

/** A "YYYY-MM-DD" query value, or null when missing or malformed. */
export function parseDateParam(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** First value of a query-string param ("" when missing). */
export function param(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Order-count filter choices on the Customers list. */
export const ORDER_COUNT_FILTERS = [
  { value: "", label: "Any number of orders" },
  { value: "none", label: "No orders" },
  { value: "1", label: "1 or more" },
  { value: "5", label: "5 or more" },
  { value: "10", label: "10 or more" },
] as const;

export function matchesOrderCount(filter: string, count: number): boolean {
  if (filter === "none") return count === 0;
  const min = Number(filter);
  return Number.isInteger(min) && min > 0 ? count >= min : true;
}

/** Order statuses that count as a real order (money moved), same as KPIs. */
export const PLACED_ORDER_STATUSES = ["paid", "refunded", "partially_refunded"] as const;

// City and state on the Vendors and Customers lists. A place is shown and
// filtered as "Evanston, IL": the city as typed (extra spaces removed) and the
// state code upper-cased. Cities match case-insensitively, so "evanston" and
// "Evanston" are one filter choice.

export interface Place {
  city: string;
  state: string;
}

/** A tidy place from stored city/state values, or null when both are blank. */
export function toPlace(
  city: string | null | undefined,
  state: string | null | undefined,
): Place | null {
  const c = (city ?? "").trim().replace(/\s+/g, " ");
  const s = (state ?? "").trim().toUpperCase();
  return c || s ? { city: c, state: s } : null;
}

/** "Evanston, IL", "Evanston" or "IL". */
export function placeLabel(place: Place): string {
  return [place.city, place.state].filter(Boolean).join(", ");
}

/** True when `place` is the city filter's choice (a placeLabel value). */
export function matchesCity(filter: string, place: Place | null): boolean {
  if (!filter) return true;
  return (
    !!place?.city &&
    placeLabel(place).toLowerCase() === filter.trim().toLowerCase()
  );
}

/**
 * City filter choices: one per city and state, sorted by state then city,
 * limited to `state` when a state is chosen. When two spellings differ only by
 * case, the first one seen is shown.
 */
export function cityOptions(places: (Place | null)[], state = ""): string[] {
  const byKey = new Map<string, Place>();
  for (const p of places) {
    if (!p?.city || (state && p.state !== state)) continue;
    const key = placeLabel(p).toLowerCase();
    if (!byKey.has(key)) byKey.set(key, p);
  }
  return Array.from(byKey.values())
    .sort(
      (a, b) => a.state.localeCompare(b.state) || a.city.localeCompare(b.city),
    )
    .map(placeLabel);
}
