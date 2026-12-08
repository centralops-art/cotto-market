/** Pure helpers for saved addresses (HANDOFF.md §63 group 4); the hook and
 * writes are in saved-addresses.ts. */

export const MAX_SAVED_ADDRESSES = 3;
export const SAVED_ADDRESS_LABEL_MAX = 30;

export interface SavedAddress {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  instructions: string | null;
  is_default: boolean;
  last_used_at: string | null;
  created_at: string;
}

/** Suggestion order: most recently used first, never-used ones by newest. */
export function orderSavedAddresses<T extends Pick<SavedAddress, "last_used_at" | "created_at">>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.last_used_at && b.last_used_at) return b.last_used_at.localeCompare(a.last_used_at);
    if (a.last_used_at) return -1;
    if (b.last_used_at) return 1;
    return b.created_at.localeCompare(a.created_at);
  });
}

export function savedAddressText(a: Pick<SavedAddress, "line1" | "line2" | "city" | "state" | "zip">): string {
  return `${a.line1}${a.line2 ? `, ${a.line2}` : ""}, ${a.city}, ${a.state} ${a.zip}`;
}

/** Same place as a saved one (street, city, state, ZIP; case and spacing
 * ignored), so the cart doesn't offer to save it twice. */
export function sameStreetAddress(
  a: { line1: string; city: string; state: string; zip: string },
  b: { line1: string; city: string; state: string; zip: string }
): boolean {
  const n = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return n(a.line1) === n(b.line1) && n(a.city) === n(b.city) && n(a.state) === n(b.state) && n(a.zip) === n(b.zip);
}
