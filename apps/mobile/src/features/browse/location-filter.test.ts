import { describe, expect, it } from "vitest";
import {
  NO_LOCATION_FILTER,
  buildLocationOptions,
  cityKey,
  describeLocation,
  matchesLocation,
  placeLabel,
  setLocationLevel,
  type LocatedVendor,
  type RegionInfo,
} from "./location-filter";

const regions: RegionInfo[] = [
  { id: "ns", name: "North Shore Chicago", state: "IL" },
  { id: "mke", name: "Milwaukee", state: "WI" },
  { id: "nyc", name: "Lower Manhattan", state: "NY" },
];

const vendors: LocatedVendor[] = [
  { region_id: "ns", city: "Evanston", state: "IL" },
  { region_id: "ns", city: " evanston ", state: "il" },
  { region_id: "ns", city: "Wilmette", state: "IL" },
  { region_id: "mke", city: "Milwaukee", state: "WI" },
  { region_id: "nyc", city: "New  York", state: "NY" },
  { region_id: null, city: "Springfield", state: "IL" },
  { region_id: null, city: null, state: null },
];

describe("labels and keys", () => {
  it("formats City, ST and tolerates blanks", () => {
    expect(placeLabel("Evanston", "il")).toBe("Evanston, IL");
    expect(placeLabel(null, "IL")).toBe("IL");
    expect(placeLabel("  ", null)).toBeNull();
  });
  it("keys cities case- and space-insensitively, per state", () => {
    expect(cityKey(" Evanston ", "il")).toBe(cityKey("evanston", "IL"));
    expect(cityKey("Springfield", "IL")).not.toBe(cityKey("Springfield", "MO"));
    expect(cityKey("Evanston", null)).toBeNull();
  });
});

describe("buildLocationOptions", () => {
  it("lists states, regions and cities with kitchen counts", () => {
    const o = buildLocationOptions(vendors, regions, NO_LOCATION_FILTER);
    expect(o.states).toEqual([
      { value: "IL", label: "IL", count: 4 },
      { value: "NY", label: "NY", count: 1 },
      { value: "WI", label: "WI", count: 1 },
    ]);
    expect(o.regions.map((r) => r.label)).toEqual(["Lower Manhattan (NY)", "Milwaukee (WI)", "North Shore Chicago (IL)"]);
    expect(o.cities.find((c) => c.label === "Evanston, IL")?.count).toBe(2);
    expect(o.cities.map((c) => c.label)).toContain("New York, NY");
  });
  it("narrows regions and cities by the chosen state and region", () => {
    const il = buildLocationOptions(vendors, regions, { state: "IL", regionId: null, city: null });
    expect(il.regions).toEqual([{ value: "ns", label: "North Shore Chicago", count: 3 }]);
    expect(il.cities.map((c) => c.label)).toEqual(["Evanston, IL", "Springfield, IL", "Wilmette, IL"]);
    const ns = buildLocationOptions(vendors, regions, { state: "IL", regionId: "ns", city: null });
    expect(ns.cities.map((c) => c.label)).toEqual(["Evanston, IL", "Wilmette, IL"]);
  });
  it("leaves out regions it doesn't know (inactive) and kitchens with no region", () => {
    const o = buildLocationOptions([{ region_id: "gone", city: "X", state: "IL" }], regions, NO_LOCATION_FILTER);
    expect(o.regions).toEqual([]);
    expect(o.cities).toHaveLength(1);
  });
});

describe("matchesLocation", () => {
  it("matches every level", () => {
    expect(vendors.filter((v) => matchesLocation(v, NO_LOCATION_FILTER))).toHaveLength(vendors.length);
    expect(vendors.filter((v) => matchesLocation(v, { state: "IL", regionId: null, city: null }))).toHaveLength(4);
    expect(vendors.filter((v) => matchesLocation(v, { state: "IL", regionId: "ns", city: null }))).toHaveLength(3);
    expect(vendors.filter((v) => matchesLocation(v, { state: "IL", regionId: null, city: cityKey("Evanston", "IL") }))).toHaveLength(2);
  });
});

describe("setLocationLevel", () => {
  it("clears narrower levels and fills the state from a region or city", () => {
    const f1 = setLocationLevel({ state: "IL", regionId: "ns", city: "evanston|IL" }, "state", "WI", regions);
    expect(f1).toEqual({ state: "WI", regionId: null, city: null });
    expect(setLocationLevel(NO_LOCATION_FILTER, "regionId", "nyc", regions)).toEqual({ state: "NY", regionId: "nyc", city: null });
    expect(setLocationLevel(NO_LOCATION_FILTER, "city", "evanston|IL", regions)).toEqual({ state: "IL", regionId: null, city: "evanston|IL" });
    expect(setLocationLevel({ state: "IL", regionId: "ns", city: "evanston|IL" }, "city", null, regions)).toEqual({
      state: "IL",
      regionId: "ns",
      city: null,
    });
  });
});

describe("describeLocation", () => {
  it("names the narrowest choice", () => {
    const o = buildLocationOptions(vendors, regions, NO_LOCATION_FILTER);
    expect(describeLocation(NO_LOCATION_FILTER, o, regions)).toBe("All locations");
    expect(describeLocation({ state: "IL", regionId: null, city: null }, o, regions)).toBe("IL");
    expect(describeLocation({ state: "IL", regionId: "ns", city: null }, o, regions)).toBe("North Shore Chicago");
    expect(describeLocation({ state: "IL", regionId: null, city: "evanston|IL" }, o, regions)).toBe("Evanston, IL");
  });
});
