import { describe, expect, it } from "vitest";
import {
  cityOptions,
  matchesCity,
  matchesOrderCount,
  matchesSearch,
  normalizeQuery,
  parseDateParam,
  placeLabel,
  toPlace,
} from "./list-search";

describe("matchesSearch", () => {
  const vendor = { text: ["Deebus Mero's Kitchen", "deebus@example.com", "60201"], phones: ["+18475551234"] };

  it("matches everything for an empty query", () => {
    expect(matchesSearch("", vendor)).toBe(true);
  });
  it("matches name, email and ZIP case-insensitively", () => {
    expect(matchesSearch(normalizeQuery("  DEEBUS "), vendor)).toBe(true);
    expect(matchesSearch("example.com", vendor)).toBe(true);
    expect(matchesSearch("60201", vendor)).toBe(true);
  });
  it("needs every word to match somewhere", () => {
    expect(matchesSearch("mero kitchen", vendor)).toBe(true);
    expect(matchesSearch("mero bakery", vendor)).toBe(false);
  });
  it("matches phone numbers by digits, whatever the formatting", () => {
    expect(matchesSearch("(847) 555-12", vendor)).toBe(true);
    expect(matchesSearch("847.555.1234", vendor)).toBe(true);
    expect(matchesSearch("312 555", vendor)).toBe(false);
  });
  it("still finds a digit query in text fields (ZIP)", () => {
    expect(matchesSearch("602", vendor)).toBe(true);
  });
  it("ignores missing fields", () => {
    expect(matchesSearch("x", { text: [null, undefined], phones: [null] })).toBe(false);
  });
});

describe("parseDateParam", () => {
  it("accepts YYYY-MM-DD only", () => {
    expect(parseDateParam("2026-12-05")).toBe("2026-12-05");
    expect(parseDateParam("12/05/2026")).toBeNull();
    expect(parseDateParam("2026-13-45")).toBeNull();
    expect(parseDateParam(undefined)).toBeNull();
    expect(parseDateParam(["2026-01-02"])).toBe("2026-01-02");
  });
});

describe("matchesOrderCount", () => {
  it("filters by order count", () => {
    expect(matchesOrderCount("", 0)).toBe(true);
    expect(matchesOrderCount("none", 0)).toBe(true);
    expect(matchesOrderCount("none", 1)).toBe(false);
    expect(matchesOrderCount("5", 4)).toBe(false);
    expect(matchesOrderCount("5", 5)).toBe(true);
    expect(matchesOrderCount("junk", 3)).toBe(true);
  });
});

describe("places", () => {
  it("tidies city and state", () => {
    expect(toPlace("  Evanston  ", " il ")).toEqual({
      city: "Evanston",
      state: "IL",
    });
    expect(toPlace("Oak   Park", null)).toEqual({
      city: "Oak Park",
      state: "",
    });
    expect(toPlace(" ", null)).toBeNull();
  });
  it("labels", () => {
    expect(placeLabel({ city: "Evanston", state: "IL" })).toBe("Evanston, IL");
    expect(placeLabel({ city: "", state: "IL" })).toBe("IL");
  });
  it("matches the city filter case-insensitively, state included", () => {
    expect(matchesCity("", null)).toBe(true);
    expect(matchesCity("evanston, il", toPlace("Evanston", "IL"))).toBe(true);
    expect(matchesCity("Springfield, IL", toPlace("Springfield", "MO"))).toBe(
      false,
    );
    expect(matchesCity("Evanston, IL", null)).toBe(false);
    expect(matchesCity("IL", toPlace("", "IL"))).toBe(false);
  });
  it("lists one choice per city and state, limited to a chosen state", () => {
    const places = [
      toPlace("evanston", "IL"),
      toPlace("Evanston", "IL"),
      toPlace("Springfield", "MO"),
      toPlace("Chicago", "IL"),
      toPlace("", "IL"),
      null,
    ];
    expect(cityOptions(places)).toEqual([
      "Chicago, IL",
      "evanston, IL",
      "Springfield, MO",
    ]);
    expect(cityOptions(places, "MO")).toEqual(["Springfield, MO"]);
  });
});
