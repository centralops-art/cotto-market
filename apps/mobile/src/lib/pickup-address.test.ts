import { describe, expect, it } from "vitest";
import { formatPickupAddress } from "./pickup-address";

describe("formatPickupAddress", () => {
  it("adds the unit line after the street (§61 group C)", () => {
    expect(
      formatPickupAddress({ address_line1: "123 Main St", address_line2: " Unit 4 ", city: "Evanston", state: "IL", zip: "60201" })
    ).toBe("123 Main St, Unit 4, Evanston, IL 60201");
  });
  it("formats a full address", () => {
    expect(formatPickupAddress({ address_line1: "123 Main St", city: "Evanston", state: "IL", zip: "60201" })).toBe(
      "123 Main St, Evanston, IL 60201",
    );
  });

  it("skips missing parts", () => {
    expect(formatPickupAddress({ address_line1: "123 Main St", city: null, state: "IL", zip: null })).toBe("123 Main St, IL");
  });

  it("returns null without a street line", () => {
    expect(formatPickupAddress({ address_line1: "  ", city: "Evanston" })).toBeNull();
    expect(formatPickupAddress(null)).toBeNull();
  });
});
