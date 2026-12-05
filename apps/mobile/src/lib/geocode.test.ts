import { describe, expect, it } from "vitest";
import { houseNumberOf, type MapboxFeature, pickStreetMatch, sameStreet } from "./geocode";

// Shapes taken from real Mapbox v5 responses (2026-12-05, types=address).
const evanston = (zip = "60201"): MapboxFeature["context"] => [
  { id: "neighborhood.1", text: "Downtown" },
  { id: "postcode.2", text: zip },
  { id: "place.3", text: "Evanston" },
  { id: "region.4", text: "Illinois", short_code: "US-IL" },
  { id: "country.5", text: "United States", short_code: "us" },
];
const chicagoAve: MapboxFeature = {
  place_type: ["address"],
  address: "1501",
  text: "Chicago Avenue",
  place_name: "1501 Chicago Avenue, Evanston, Illinois 60201, United States",
  center: [-87.68, 42.04],
  context: evanston(),
};
// What Mapbox returns for "Chicago Ave, Evanston" (no number) or a number
// that doesn't exist: a different street, with no house number.
const streetOnly: MapboxFeature = {
  place_type: ["address"],
  text: "Broadway Avenue",
  place_name: "Broadway Avenue, Evanston, Illinois 60201, United States",
  center: [-87.69, 42.05],
  context: evanston(),
};
// Without types=address, a made-up street came back as the ZIP itself.
const zipOnly: MapboxFeature = {
  place_type: ["postcode"],
  text: "60201",
  place_name: "Evanston, Illinois 60201, United States",
  center: [-87.69, 42.05],
  context: [{ id: "place.1", text: "Evanston" }, { id: "region.2", text: "Illinois", short_code: "US-IL" }],
};

const input = { line1: "1501 Chicago Ave", city: "Evanston", state: "IL", zip: "60201" };

describe("houseNumberOf", () => {
  it("reads the leading number", () => {
    expect(houseNumberOf("1501 Chicago Ave")).toBe("1501");
    expect(houseNumberOf(" 123A Main St")).toBe("123");
    expect(houseNumberOf("Chicago Ave")).toBeNull();
  });
});

describe("sameStreet", () => {
  it("treats abbreviations, directions and units as the same street", () => {
    expect(sameStreet("1501 Chicago Ave", "Chicago Avenue")).toBe(true);
    expect(sameStreet("1501 N. Chicago Ave Apt 2", "Chicago Avenue")).toBe(true);
    expect(sameStreet("1501 Chicago Ave #2", "Chicago Avenue")).toBe(true);
    expect(sameStreet("1600 Pennsylvania Ave NW", "Pennsylvania Avenue Northwest")).toBe(true);
    expect(sameStreet("10 Fifth Ave", "5th Avenue")).toBe(true);
    expect(sameStreet("1600 W North Ave", "North Avenue")).toBe(true);
  });
  it("allows one typo in a longer word", () => {
    expect(sameStreet("1501 Chicgo Ave", "Chicago Avenue")).toBe(true);
  });
  it("refuses a different street", () => {
    expect(sameStreet("1 Battery Park Plz", "Battery Place")).toBe(false);
    expect(sameStreet("1501 Chicago Ave", "Chicago Street")).toBe(false);
    expect(sameStreet("123 Oak St", "Oat Street")).toBe(false);
    expect(sameStreet("123 Zzyzx Fooberry St", "Mooberry Street")).toBe(false);
  });
});

describe("pickStreetMatch", () => {
  it("refuses the same number on a differently named street, naming it", () => {
    const batteryPlace: MapboxFeature = {
      ...chicagoAve,
      address: "1",
      text: "Battery Place",
      place_name: "1 Battery Place, New York, New York 10004, United States",
      context: [
        { id: "postcode.1", text: "10004" },
        { id: "region.2", text: "New York", short_code: "US-NY" },
      ],
    };
    const r = pickStreetMatch([batteryPlace], { line1: "1 Battery Park Plz", city: "New York", state: "NY", zip: "10004" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/closest match is 1 Battery Place/);
  });
  it("accepts a street address with the same number, ZIP and state", () => {
    const r = pickStreetMatch([chicagoAve], input);
    expect(r).toEqual({ ok: true, coords: { lat: 42.04, lng: -87.68 }, matched: "1501 Chicago Avenue, Evanston, Illinois 60201" });
  });
  it("accepts lower-case state and spaces", () => {
    expect(pickStreetMatch([chicagoAve], { ...input, state: " il ", zip: " 60201 " }).ok).toBe(true);
  });
  it("needs a house number", () => {
    const r = pickStreetMatch([chicagoAve], { ...input, line1: "Chicago Ave" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/house number/);
  });
  it("refuses a ZIP-only match (the original bug)", () => {
    expect(pickStreetMatch([zipOnly], { ...input, line1: "123 Zzyzx Fooberry St" }).ok).toBe(false);
  });
  it("refuses a street match without that house number", () => {
    expect(pickStreetMatch([streetOnly], { ...input, line1: "99999 Chicago Ave" }).ok).toBe(false);
  });
  it("refuses a different house number", () => {
    expect(pickStreetMatch([chicagoAve], { ...input, line1: "1503 Chicago Ave" }).ok).toBe(false);
  });
  it("names the right ZIP when the address is in another one", () => {
    const r = pickStreetMatch([chicagoAve], { ...input, zip: "60202" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Its ZIP is 60201, not 60202/);
  });
  it("names the state when the address is in another one", () => {
    const r = pickStreetMatch([chicagoAve], { ...input, state: "WI" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/in IL, not WI/);
  });
  it("uses a later result when the first is elsewhere", () => {
    const elsewhere = { ...chicagoAve, context: evanston("60202"), center: [0, 0] as [number, number] };
    const r = pickStreetMatch([elsewhere, chicagoAve], input);
    expect(r.ok && r.coords.lat).toBe(42.04);
  });
  it("says it couldn't find it when nothing matches", () => {
    const r = pickStreetMatch([], input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/couldn't find 1501 Chicago Ave in 60201/);
  });
});
