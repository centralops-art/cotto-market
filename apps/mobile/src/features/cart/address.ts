// Delivery address state for the cart: one per unbundled delivery order, and
// one shared by every bundled order (HANDOFF.md §40: a bundle's address is
// entered once).

const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;

export interface AddressUI {
  line1: string;
  city: string;
  state: string;
  zip: string;
  instructions: string;
  coords: { lat: number; lng: number } | null;
  geocoding: boolean;
  error: string | null;
}

export function emptyAddress(): AddressUI {
  return { line1: "", city: "", state: "", zip: "", instructions: "", coords: null, geocoding: false, error: null };
}

/** The deliveryAddress body the checkout functions take. */
export function toDeliveryAddress(a: AddressUI) {
  if (!a.coords) return null;
  return {
    line1: a.line1,
    city: a.city,
    state: a.state,
    zip: a.zip,
    lat: a.coords.lat,
    lng: a.coords.lng,
    instructions: a.instructions || undefined,
  };
}

/** Looks the address up on Mapbox; returns coordinates or a message to show. */
export async function geocodeAddress(a: AddressUI): Promise<{ coords: { lat: number; lng: number } } | { error: string }> {
  if (!a.line1.trim() || !a.city.trim() || !a.state.trim() || !a.zip.trim()) return { error: "Fill in the full address first." };
  if (!MAPBOX_TOKEN) return { error: "Mapbox isn't configured." };
  try {
    const query = encodeURIComponent(`${a.line1}, ${a.city}, ${a.state} ${a.zip}`);
    const res = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${query}.json?access_token=${MAPBOX_TOKEN}&limit=1&country=us`);
    const json = await res.json();
    const feature = json.features?.[0];
    if (!feature) return { error: "Couldn't find that address." };
    const [lng, lat] = feature.center as [number, number];
    return { coords: { lat, lng } };
  } catch {
    return { error: "Couldn't reach Mapbox. Try again." };
  }
}
