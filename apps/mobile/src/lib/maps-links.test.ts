import { describe, expect, it } from "vitest";
import { addressUrls, directionsUrls } from "./maps-links";

describe("directionsUrls", () => {
  it("tries Google, then Apple Maps on iOS", () => {
    expect(directionsUrls(42.05, -87.68, "ios")).toEqual([
      "https://www.google.com/maps/dir/?api=1&destination=42.05,-87.68",
      "https://maps.apple.com/?daddr=42.05,-87.68",
    ]);
  });

  it("tries Google, then any maps app on Android", () => {
    expect(directionsUrls(42.05, -87.68, "android")).toEqual([
      "https://www.google.com/maps/dir/?api=1&destination=42.05,-87.68",
      "geo:42.05,-87.68?q=42.05,-87.68",
    ]);
  });
});

describe("addressUrls", () => {
  it("encodes the address for both links", () => {
    expect(addressUrls("123 Main St, Evanston, IL 60201", "ios")).toEqual([
      "https://maps.google.com/?q=123%20Main%20St%2C%20Evanston%2C%20IL%2060201",
      "https://maps.apple.com/?q=123%20Main%20St%2C%20Evanston%2C%20IL%2060201",
    ]);
  });

  it("falls back to geo: on Android", () => {
    expect(addressUrls("1 A St", "android")[1]).toBe("geo:0,0?q=1%20A%20St");
  });
});
