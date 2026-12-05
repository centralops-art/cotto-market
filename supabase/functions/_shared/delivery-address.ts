// The delivery address as stored in `delivery_address` (vendor_suborders,
// delivery_bundles). Only these fields are kept: before 2026-12-05 single
// checkout stored the app's object as is, so any extra field the caller sent
// was saved too. `line2` (apartment / unit, optional) was added then
// (HANDOFF.md §58 group 5); keep DELIVERY_LINE2_MAX in step with
// packages/shared/src/delivery-address.ts.

export const DELIVERY_LINE2_MAX = 60;

export interface StoredDeliveryAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  instructions?: string;
}

/** Call after the address has been validated (line1/city/state/zip, lat/lng). */
export function storedDeliveryAddress(addr: {
  line1: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  instructions?: string;
  line2?: unknown;
}): StoredDeliveryAddress {
  const line2 = typeof addr.line2 === "string" ? addr.line2.trim().slice(0, DELIVERY_LINE2_MAX) : "";
  return {
    line1: addr.line1,
    ...(line2 ? { line2 } : {}),
    city: addr.city,
    state: addr.state,
    zip: addr.zip,
    lat: addr.lat,
    lng: addr.lng,
    instructions: addr.instructions,
  };
}
