import { describe, expect, it } from "vitest";
import { formatPickupAddress } from "./pickup-address";

describe("formatPickupAddress", () => {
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
