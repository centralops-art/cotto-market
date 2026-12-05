// Unread message counting for the badges (HANDOFF.md §58 group 5). Pure, so
// it's unit tested; the query lives in use-unread-messages.ts.

export interface UnreadMessages {
  /** Unread counts per tab: as the customer, as the cook, as the driver. */
  tabs: { orders: number; kitchen: number; deliveries: number };
  /** Suborders (order threads) with an unread message for me. */
  suborderIds: Set<string>;
  /** Bundles with an unread message on any of their stops. */
  bundleIds: Set<string>;
}

export const EMPTY_UNREAD: UnreadMessages = { tabs: { orders: 0, kitchen: 0, deliveries: 0 }, suborderIds: new Set(), bundleIds: new Set() };

export type UnreadRow = {
  vendor_suborder_id: string;
  vendor_suborders: {
    delivery_bundle_id: string | null;
    orders: { customer_profile_id: string } | null;
    vendors: { owner_profile_id: string } | null;
  } | null;
};

/** Which tab a message to `me` belongs to. RLS may hide the order or the
 * kitchen from a driver, so "not mine as customer or cook" means driver. */
export function unreadTab(row: UnreadRow, me: string): keyof UnreadMessages["tabs"] {
  const so = row.vendor_suborders;
  if (so?.orders?.customer_profile_id === me) return "orders";
  if (so?.vendors?.owner_profile_id === me) return "kitchen";
  return so ? "deliveries" : "orders";
}

export function summarizeUnread(rows: UnreadRow[], me: string): UnreadMessages {
  const out: UnreadMessages = { tabs: { orders: 0, kitchen: 0, deliveries: 0 }, suborderIds: new Set(), bundleIds: new Set() };
  for (const row of rows) {
    out.tabs[unreadTab(row, me)] += 1;
    out.suborderIds.add(row.vendor_suborder_id);
    const bundleId = row.vendor_suborders?.delivery_bundle_id;
    if (bundleId) out.bundleIds.add(bundleId);
  }
  return out;
}
