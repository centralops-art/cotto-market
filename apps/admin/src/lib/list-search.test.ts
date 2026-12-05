import { describe, expect, it } from "vitest";
import { matchesOrderCount, matchesSearch, normalizeQuery, parseDateParam } from "./list-search";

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
