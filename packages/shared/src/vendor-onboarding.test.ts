import { describe, expect, it } from "vitest";
import { UNSUPPORTED_KITCHEN_STATE_MESSAGE, isSupportedKitchenState, serviceAddressSchema } from "./vendor-onboarding";

const address = { addressLine1: "1 Main St", city: "Evanston", state: "IL", zip: "60201" };

describe("kitchen address state (interim Illinois-only, HANDOFF §51)", () => {
  it("accepts Illinois in any case", () => {
    expect(isSupportedKitchenState("IL")).toBe(true);
    expect(isSupportedKitchenState(" il ")).toBe(true);
    expect(serviceAddressSchema.safeParse({ ...address, state: "il" }).success).toBe(true);
  });

  it("refuses other states with the Illinois message", () => {
    const parsed = serviceAddressSchema.safeParse({ ...address, city: "Tallahassee", state: "FL", zip: "32307" });
    expect(parsed.success).toBe(false);
    expect(parsed.success ? null : parsed.error.issues[0]?.message).toBe(UNSUPPORTED_KITCHEN_STATE_MESSAGE);
  });

  it("still asks for a 2-letter code first", () => {
    const parsed = serviceAddressSchema.safeParse({ ...address, state: "Illinois" });
    expect(parsed.success ? null : parsed.error.issues[0]?.message).toBe("Use a 2-letter state code");
  });
});
