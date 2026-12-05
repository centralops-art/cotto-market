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
