import { z } from "zod";

export const VENDOR_TYPES = ["home_cook", "farmers_market", "pop_up", "food_truck"] as const;
export type VendorType = (typeof VENDOR_TYPES)[number];

export const VENDOR_TYPE_LABELS: Record<VendorType, string> = {
  home_cook: "Home Cook",
  farmers_market: "Farmers Market",
  pop_up: "Pop-Up",
  food_truck: "Food Truck",
};

export const businessBasicsSchema = z.object({
  storefrontName: z.string().trim().min(1, "Storefront name is required"),
  tagline: z.string().trim().max(140).optional().or(z.literal("")),
  vendorTypes: z.array(z.enum(VENDOR_TYPES)).min(1, "Choose at least one vendor type"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9()\-.\s]{7,20}$/, "Enter a valid phone number"),
  email: z.string().trim().toLowerCase().email(),
});
export type BusinessBasicsInput = z.infer<typeof businessBasicsSchema>;

/**
 * US states + DC (the `states` table, 0077). A kitchen anywhere in the US
 * can sign up: in a state Cotto hasn't opened, the database waitlists it
 * (0078), and the app says so (HANDOFF §54 B step 5). This replaced the
 * Illinois-only check from §51.
 */
export const US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS",
  "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC",
  "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
] as const;
export const INVALID_STATE_MESSAGE = "Enter a US state code, like IL";

export function isUsStateCode(state: string): boolean {
  return (US_STATE_CODES as readonly string[]).includes(state.trim().toUpperCase());
}

export const serviceAddressSchema = z.object({
  addressLine1: z.string().trim().min(1, "Street address is required"),
  // Apartment, suite or unit (§61 group C). Not part of the map lookup.
  addressLine2: z.string().trim().max(60, "Keep the unit line under 60 characters").optional(),
  city: z.string().trim().min(1, "City is required"),
  state: z
    .string()
    .trim()
    .length(2, "Use a 2-letter state code")
    .refine(isUsStateCode, INVALID_STATE_MESSAGE),
  zip: z.string().trim().regex(/^\d{5}$/, "Enter a 5-digit ZIP"),
});
export type ServiceAddressInput = z.infer<typeof serviceAddressSchema>;

export const cfpmCertSchema = z.object({
  cfpmCertExpiresOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
});
export type CfpmCertInput = z.infer<typeof cfpmCertSchema>;

export const cottageFoodAgreementSchema = z.object({
  agreed: z.boolean().refine((v) => v === true, "You must accept the cottage food law agreement to continue"),
});
export type CottageFoodAgreementInput = z.infer<typeof cottageFoodAgreementSchema>;

// Is the kitchen's street address shown to customers (HANDOFF.md §58 group 7)?
// showAddress is null until the cook chooses: then every kitchen shows it
// except a home-cook-only one. Same rule as vendor_shows_address (0081).
export function effectiveShowAddress(showAddress: boolean | null | undefined, vendorTypes: readonly string[] | null | undefined): boolean {
  if (showAddress != null) return showAddress;
  const types = vendorTypes ?? [];
  return !types.every((t) => t === "home_cook");
}
