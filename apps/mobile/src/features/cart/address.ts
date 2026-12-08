// Delivery address state for the cart: one per unbundled delivery order, and
// one shared by every bundled order (HANDOFF.md §40: a bundle's address is
// entered once).

import { DELIVERY_LINE2_MAX } from "@cotto/shared";
import { geocodeStreetAddress } from "../../lib/geocode";
import { savedAddressText, type SavedAddress } from "../../lib/saved-address-order";

export interface AddressUI {
  line1: string;
  /** Apartment / unit (optional, HANDOFF.md §58 group 5). Not part of the map lookup. */
  line2: string;
  city: string;
  state: string;
  zip: string;
  instructions: string;
  coords: { lat: number; lng: number } | null;
  /** Mapbox's matched address, shown under the form once confirmed. */
  matched: string | null;
  geocoding: boolean;
  error: string | null;
  /** The saved address this came from (0088, §63 group 4), cleared when the
   * street, city, state or ZIP is edited. */
  savedAddressId: string | null;
}

export function emptyAddress(): AddressUI {
  return { line1: "", line2: "", city: "", state: "", zip: "", instructions: "", coords: null, matched: null, geocoding: false, error: null, savedAddressId: null };
}

/** A saved address, already checked when it was saved, so no new lookup. */
export function fromSavedAddress(a: SavedAddress): AddressUI {
  return {
    line1: a.line1,
    line2: a.line2 ?? "",
    city: a.city,
    state: a.state,
    zip: a.zip,
    instructions: a.instructions ?? "",
    coords: { lat: a.lat, lng: a.lng },
    matched: savedAddressText(a),
    geocoding: false,
    error: null,
    savedAddressId: a.id,
  };
}

/** The deliveryAddress body the checkout functions take. */
export function toDeliveryAddress(a: AddressUI) {
  if (!a.coords) return null;
  return {
    line1: a.line1,
    line2: a.line2.trim().slice(0, DELIVERY_LINE2_MAX) || undefined,
    city: a.city,
    state: a.state,
    zip: a.zip,
    lat: a.coords.lat,
    lng: a.coords.lng,
    instructions: a.instructions || undefined,
  };
}

/** Looks the address up on Mapbox, street-level only (lib/geocode.ts, HANDOFF.md §58 group 4). */
export async function geocodeAddress(a: AddressUI) {
  if (!a.line1.trim() || !a.city.trim() || !a.state.trim() || !a.zip.trim()) {
    return { ok: false as const, error: "Fill in the full address first." };
  }
  return geocodeStreetAddress(a);
}
