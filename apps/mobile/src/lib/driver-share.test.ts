import { describe, expect, it, vi } from "vitest";

import { driverShareNote } from "./driver-share";

vi.mock("./supabase", () => ({ supabase: {} }));

describe("driverShareNote", () => {
  it("shows the region's whole-number share", () => {
    expect(driverShareNote([80])).toMatch(/^80% of the delivery fee currently goes to your driver\./);
  });

  it("keeps one decimal for fractional shares", () => {
    expect(driverShareNote([82.5])).toMatch(/^82\.5% /);
    expect(driverShareNote([82.55])).toMatch(/^82\.6% /);
  });

  it("agrees across a bundle's kitchens", () => {
    expect(driverShareNote([80, 80, 80])).toMatch(/^80% /);
  });

  it("says nothing when regions disagree or a share is missing", () => {
    expect(driverShareNote([80, 75])).toBeNull();
    expect(driverShareNote([80, null])).toBeNull();
    expect(driverShareNote([])).toBeNull();
  });

  it("says nothing for a zero or out-of-range share", () => {
    expect(driverShareNote([0])).toBeNull();
    expect(driverShareNote([120])).toBeNull();
  });
});
