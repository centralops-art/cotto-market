/**
 * Retail delivery fee (RDF): a flat per-delivery fee some states put on
 * retail deliveries (Colorado, Minnesota). HANDOFF §54 B step 4.
 *
 * Settings live on the delivery address's `states` row (0077). Cotto adds
 * the fee to its own delivery charge, keeps it out of the driver's split,
 * and reports it by state and month for remittance (0079).
 *
 * MIRRORED in supabase/functions/_shared/retail-delivery-fee.ts (Deno can't
 * import this file, §5). Keep the two in step; this copy has the tests.
 */

export type RdfExemptRule = "none" | "food" | "all_items_exempt";

export interface RdfStateSettings {
  code: string;
  name: string;
  rdf_cents: number;
  rdf_exempt_rule: RdfExemptRule | string;
  rdf_min_order_cents: number;
  /** "YYYY-MM-DD". Null means not switched on: no fee, whatever the amount. */
  rdf_effective_from: string | null;
}

export interface RdfOrder {
  /** Food subtotal of everything in this delivery, before tax. */
  subtotalCents: number;
  /** Sales tax on that food (0 = every item was tax exempt). */
  taxCents: number;
  /** The delivery's date in the state's time zone, "YYYY-MM-DD". */
  deliveryDate: string;
}

/**
 * The fee for one delivery, in cents (0 when it doesn't apply).
 *   - no state row, no amount, or no effective date yet (or it's later): 0
 *   - order below the state's minimum: 0
 *   - 'food': food deliveries are exempt; every Cotto item is food, so 0
 *   - 'all_items_exempt': exempt only if every item is exempt from sales
 *     tax, i.e. the delivery's sales tax came to 0
 *   - 'none': always applies
 */
export function retailDeliveryFeeCents(state: RdfStateSettings | null | undefined, order: RdfOrder): number {
  if (!state || state.rdf_cents <= 0 || !state.rdf_effective_from) return 0;
  if (order.deliveryDate < state.rdf_effective_from) return 0;
  if (order.subtotalCents < state.rdf_min_order_cents) return 0;
  switch (state.rdf_exempt_rule) {
    case "none":
      return state.rdf_cents;
    case "food":
      return 0;
    case "all_items_exempt":
      return order.taxCents > 0 ? state.rdf_cents : 0;
    default:
      // Unknown rule: charge nothing rather than guess (the DB check
      // constraint keeps this from happening).
      return 0;
  }
}

/** "Colorado retail delivery fee" for receipts and the cart. */
export function retailDeliveryFeeLabel(stateName: string): string {
  return `${stateName} retail delivery fee`;
}
