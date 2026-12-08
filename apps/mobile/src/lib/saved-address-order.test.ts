import { describe, expect, it } from "vitest";
import { orderSavedAddresses, sameStreetAddress, savedAddressText } from "./saved-address-order";

describe("orderSavedAddresses", () => {
  it("puts the most recently used first, then unused by newest", () => {
    const list = [
      { id: "old-unused", last_used_at: null, created_at: "2026-12-01T00:00:00Z" },
      { id: "used-earlier", last_used_at: "2026-12-03T00:00:00Z", created_at: "2026-11-01T00:00:00Z" },
      { id: "new-unused", last_used_at: null, created_at: "2026-12-05T00:00:00Z" },
      { id: "used-latest", last_used_at: "2026-12-06T00:00:00Z", created_at: "2026-10-01T00:00:00Z" },
    ];
    expect(orderSavedAddresses(list).map((a) => a.id)).toEqual(["used-latest", "used-earlier", "new-unused", "old-unused"]);
  });
});

describe("savedAddressText", () => {
  it("includes the unit only when there is one", () => {
    expect(savedAddressText({ line1: "1 Main St", line2: "Apt 2", city: "Evanston", state: "IL", zip: "60201" })).toBe("1 Main St, Apt 2, Evanston, IL 60201");
    expect(savedAddressText({ line1: "1 Main St", line2: null, city: "Evanston", state: "IL", zip: "60201" })).toBe("1 Main St, Evanston, IL 60201");
  });
});

describe("sameStreetAddress", () => {
  it("ignores case and spacing", () => {
    const a = { line1: "1 Main  St", city: "Evanston", state: "IL", zip: "60201" };
    expect(sameStreetAddress(a, { line1: "1 main st", city: "evanston ", state: "il", zip: "60201" })).toBe(true);
    expect(sameStreetAddress(a, { ...a, zip: "60202" })).toBe(false);
  });
});
