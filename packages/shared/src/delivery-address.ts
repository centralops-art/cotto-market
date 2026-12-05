// Customer delivery address as stored in `delivery_address` (jsonb on
// vendor_suborders and delivery_bundles). `line2` (apartment / unit) was
// added 2026-12-05 (HANDOFF.md §58 group 5); older orders don't have it.
// Edge functions can't import this package (§6); cron-unclaimed-delivery-check
// has its own copy of the text format.

export interface StoredDeliveryAddress {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}

/** Longest apartment / unit line the checkout functions keep. */
export const DELIVERY_LINE2_MAX = 60;

/**
 * "1501 Chicago Ave, Apt 2, Evanston" (short), or with `full`
 * "1501 Chicago Ave, Apt 2, Evanston, IL 60201". Empty parts are skipped;
 * returns "" when there's no street line.
 */
export function deliveryAddressText(addr: unknown, opts: { full?: boolean } = {}): string {
  if (!addr || typeof addr !== "object") return "";
  const a = addr as StoredDeliveryAddress;
  const line1 = a.line1?.trim();
  if (!line1) return "";
  const stateZip = opts.full ? [a.state?.trim(), a.zip?.trim()].filter(Boolean).join(" ") : "";
  return [line1, a.line2?.trim(), a.city?.trim(), stateZip].filter(Boolean).join(", ");
}
