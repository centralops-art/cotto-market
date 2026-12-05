import { describe, expect, it } from "vitest";
import { deliveryAddressText } from "./delivery-address";

describe("deliveryAddressText", () => {
  const addr = { line1: "1501 Chicago Ave", line2: "Apt 2", city: "Evanston", state: "IL", zip: "60201" };

  it("shows the unit after the street", () => {
    expect(deliveryAddressText(addr)).toBe("1501 Chicago Ave, Apt 2, Evanston");
    expect(deliveryAddressText(addr, { full: true })).toBe("1501 Chicago Ave, Apt 2, Evanston, IL 60201");
  });
  it("works for older orders without a unit", () => {
    expect(deliveryAddressText({ ...addr, line2: undefined })).toBe("1501 Chicago Ave, Evanston");
    expect(deliveryAddressText({ ...addr, line2: "  " })).toBe("1501 Chicago Ave, Evanston");
  });
  it("returns empty text without a street line", () => {
    expect(deliveryAddressText(null)).toBe("");
    expect(deliveryAddressText({ city: "Evanston" })).toBe("");
    expect(deliveryAddressText("nope")).toBe("");
  });
});
