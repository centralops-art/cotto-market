import { describe, expect, it } from "vitest";
import { INVALID_STATE_MESSAGE, US_STATE_CODES, effectiveShowAddress, isUsStateCode, serviceAddressSchema } from "./vendor-onboarding";

const address = { addressLine1: "1 Main St", city: "Evanston", state: "IL", zip: "60201" };

describe("kitchen address state (any US state, HANDOFF §54 B step 5)", () => {
  it("lists the 50 states and DC", () => {
    expect(US_STATE_CODES).toHaveLength(51);
    expect(new Set(US_STATE_CODES).size).toBe(51);
  });

  it("accepts any US state in any case", () => {
    expect(isUsStateCode("IL")).toBe(true);
    expect(isUsStateCode(" fl ")).toBe(true);
    expect(isUsStateCode("dc")).toBe(true);
    expect(serviceAddressSchema.safeParse({ ...address, city: "Tallahassee", state: "fl", zip: "32307" }).success).toBe(true);
  });

  it("refuses codes that aren't US states", () => {
    const parsed = serviceAddressSchema.safeParse({ ...address, state: "XX" });
    expect(parsed.success).toBe(false);
    expect(parsed.success ? null : parsed.error.issues[0]?.message).toBe(INVALID_STATE_MESSAGE);
    expect(isUsStateCode("PR")).toBe(false);
  });

  it("still asks for a 2-letter code first", () => {
    const parsed = serviceAddressSchema.safeParse({ ...address, state: "Illinois" });
    expect(parsed.success ? null : parsed.error.issues[0]?.message).toBe("Use a 2-letter state code");
  });
});

describe("effectiveShowAddress", () => {
  it("uses the cook's choice when made", () => {
    expect(effectiveShowAddress(true, ["home_cook"])).toBe(true);
    expect(effectiveShowAddress(false, ["food_truck"])).toBe(false);
  });
  it("defaults off only for a home-cook-only kitchen", () => {
    expect(effectiveShowAddress(null, ["home_cook"])).toBe(false);
    expect(effectiveShowAddress(null, ["home_cook", "food_truck"])).toBe(true);
    expect(effectiveShowAddress(undefined, ["pop_up"])).toBe(true);
    expect(effectiveShowAddress(null, [])).toBe(false);
  });
});
