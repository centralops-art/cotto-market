// Retail delivery fee (HANDOFF.md §54 B, step 4): a flat per-delivery fee
// some states charge (Colorado, Minnesota). Added to Cotto's delivery
// charge, never to delivery_fee_cents (the driver's split basis).
//
// retailDeliveryFeeCents / retailDeliveryFeeLabel are MIRRORED from
// packages/shared/src/retail-delivery-fee.ts (Deno can't import it, §5);
// keep the two in step, the shared copy has the tests.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface RdfStateSettings {
  code: string;
  name: string;
  time_zone: string;
  rdf_cents: number;
  rdf_exempt_rule: string;
  rdf_min_order_cents: number;
  rdf_effective_from: string | null;
}

export interface RdfOrder {
  subtotalCents: number;
  taxCents: number;
  deliveryDate: string;
}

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
      return 0;
  }
}

export function retailDeliveryFeeLabel(stateName: string): string {
  return `${stateName} retail delivery fee`;
}

export interface RetailDeliveryFee {
  cents: number;
  /** Delivery address's state code when a fee applies, else null. */
  state: string | null;
  /** "Colorado retail delivery fee", or null when no fee. */
  label: string | null;
}

export const NO_RDF: RetailDeliveryFee = { cents: 0, state: null, label: null };

/** "YYYY-MM-DD" of `at` in `timeZone`. */
function ymdIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/**
 * The fee for one delivery to an address in `stateCode`. `at` is when the
 * delivery happens (the scheduled window, or now for ASAP).
 */
export async function loadRetailDeliveryFee(
  service: SupabaseClient,
  stateCode: string | null | undefined,
  order: { subtotalCents: number; taxCents: number },
  at: Date = new Date()
): Promise<RetailDeliveryFee> {
  const code = (stateCode ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return NO_RDF;
  const { data: state, error } = await service
    .from("states")
    .select("code, name, time_zone, rdf_cents, rdf_exempt_rule, rdf_min_order_cents, rdf_effective_from")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!state) return NO_RDF;
  const cents = retailDeliveryFeeCents(state, { ...order, deliveryDate: ymdIn(at, state.time_zone) });
  return cents > 0 ? { cents, state: state.code, label: retailDeliveryFeeLabel(state.name) } : NO_RDF;
}
