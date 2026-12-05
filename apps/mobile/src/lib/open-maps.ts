import { Alert, Linking, Platform } from "react-native";
import { addressUrls, directionsUrls } from "./maps-links";

// One open at a time: a second tap while iOS is switching apps fails with
// "Unable to open URL" because the app is no longer active.
let opening = false;

async function openFirst(urls: string[], what: string): Promise<void> {
  if (opening) return;
  opening = true;
  try {
    for (const url of urls) {
      try {
        await Linking.openURL(url);
        return;
      } catch {
        // Try the next one.
      }
    }
    Alert.alert("Couldn't open maps", what);
  } finally {
    opening = false;
  }
}

/** Directions to a point in Google Maps, or the phone's own maps app. */
export function openDirections(lat: number | null | undefined, lng: number | null | undefined): void {
  if (lat == null || lng == null) return;
  void openFirst(directionsUrls(lat, lng, Platform.OS), `Directions to ${lat}, ${lng}`);
}

/** An address in Google Maps, or the phone's own maps app. */
export function openAddress(address: string): void {
  void openFirst(addressUrls(address, Platform.OS), address);
}
