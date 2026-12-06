// Kitchen pickup address for customers' pickup orders, from
// suborder_pickup_location() (0067/0084). Display-only.

export type VendorAddressFields = {
  address_line1?: string | null;
  address_line2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
};

/** "123 Main St, Unit 4, Evanston, IL 60201", or null if the street line is missing. */
export function formatPickupAddress(vendor: VendorAddressFields | null | undefined): string | null {
  const line1 = vendor?.address_line1?.trim();
  if (!line1) return null;
  const line2 = vendor?.address_line2?.trim();
  const city = vendor?.city?.trim();
  const stateZip = [vendor?.state?.trim(), vendor?.zip?.trim()].filter(Boolean).join(" ");
  return [line1, line2, city, stateZip].filter(Boolean).join(", ");
}
