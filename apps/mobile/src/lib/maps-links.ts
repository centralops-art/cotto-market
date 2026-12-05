// Map links for driver directions and pickup addresses, in the order to try
// them. Google Maps first (what drivers have always had), then the phone's
// own maps app if iOS refuses the Google link (Sentry COTTO-MOBILE-1:
// "Unable to open URL" from iOS openURL).

export type MapsPlatform = "ios" | "android" | string;

/** Turn-by-turn directions to a point. */
export function directionsUrls(lat: number, lng: number, platform: MapsPlatform): string[] {
  const point = `${lat},${lng}`;
  const google = `https://www.google.com/maps/dir/?api=1&destination=${point}`;
  if (platform === "ios") return [google, `https://maps.apple.com/?daddr=${point}`];
  if (platform === "android") return [google, `geo:${point}?q=${point}`];
  return [google];
}

/** A search for a street address. */
export function addressUrls(address: string, platform: MapsPlatform): string[] {
  const q = encodeURIComponent(address);
  const google = `https://maps.google.com/?q=${q}`;
  if (platform === "ios") return [google, `https://maps.apple.com/?q=${q}`];
  if (platform === "android") return [google, `geo:0,0?q=${q}`];
  return [google];
}
