import { describe, expect, it } from "vitest";
import { generateDeliveryWindows, isValidDeliveryWindow } from "./bundles";
import { generatePickupSlots, todayInZone, zonedPartsOf, zonedWallTimeToUTC } from "./pickup-slots";
import { defaultWeekHours, type WeekHours } from "./storefront";

// Multi-state time zones (HANDOFF §54 B step 3). 2026-01-15 is a Thursday.
const NY = "America/New_York";
const CHI = "America/Chicago";
const thursdayHours = (open: string, close: string): WeekHours => ({
  ...defaultWeekHours(),
  thursday: { closed: false, open, close },
});

describe("zonedWallTimeToUTC / zonedPartsOf", () => {
  it("New York winter (EST, UTC-5)", () => {
    const utc = zonedWallTimeToUTC(2026, 1, 15, 9, 0, NY);
    expect(utc.toISOString()).toBe("2026-01-15T14:00:00.000Z");
    expect(zonedPartsOf(utc, NY)).toEqual({ weekday: "thursday", hour: 9, minute: 0 });
  });

  it("New York summer (EDT, UTC-4)", () => {
    const utc = zonedWallTimeToUTC(2026, 7, 15, 9, 0, NY);
    expect(utc.toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });

  it("Phoenix has no DST (UTC-7 all year)", () => {
    expect(zonedWallTimeToUTC(2026, 1, 15, 9, 0, "America/Phoenix").toISOString()).toBe("2026-01-15T16:00:00.000Z");
    expect(zonedWallTimeToUTC(2026, 7, 15, 9, 0, "America/Phoenix").toISOString()).toBe("2026-07-15T16:00:00.000Z");
  });

  it("the same instant is an hour later in New York than in Chicago", () => {
    const utc = new Date("2026-01-15T15:00:00Z");
    expect(zonedPartsOf(utc, CHI).hour).toBe(9);
    expect(zonedPartsOf(utc, NY).hour).toBe(10);
  });

  it("defaults to Chicago", () => {
    expect(zonedWallTimeToUTC(2026, 1, 15, 9, 0).toISOString()).toBe("2026-01-15T15:00:00.000Z");
  });
});

describe("todayInZone", () => {
  it("is already tomorrow in New York while still today in Chicago", () => {
    const lateEvening = new Date("2026-01-16T05:30:00Z"); // 11:30pm CST, 12:30am EST
    expect(todayInZone(CHI, lateEvening)).toEqual({ year: 2026, month: 1, day: 15 });
    expect(todayInZone(NY, lateEvening)).toEqual({ year: 2026, month: 1, day: 16 });
  });
});

describe("generatePickupSlots in a kitchen's zone", () => {
  it("a 9:00-9:30 New York kitchen's slots are 9:00-9:30 Eastern", () => {
    const slots = generatePickupSlots(
      thursdayHours("09:00", "09:30"),
      { year: 2026, month: 1, day: 15 },
      new Date("2026-01-01T00:00:00Z"),
      NY
    );
    expect(slots.map((s) => s.toISOString())).toEqual([
      "2026-01-15T14:00:00.000Z",
      "2026-01-15T14:15:00.000Z",
      "2026-01-15T14:30:00.000Z",
    ]);
  });

  it("delivery windows follow the region's zone", () => {
    const now = new Date("2026-01-15T13:00:00Z"); // 8:00 Eastern
    const windows = generateDeliveryWindows([thursdayHours("09:00", "09:30")], { year: 2026, month: 1, day: 15 }, now, 30, NY);
    expect(windows.map((w) => zonedPartsOf(w, NY).hour * 60 + zonedPartsOf(w, NY).minute)).toEqual([540, 555, 570]);
  });
});

describe("isValidDeliveryWindow per kitchen zone", () => {
  const hours = thursdayHours("09:00", "10:00");
  const now = new Date("2026-01-15T00:00:00Z");

  it("10:00 Eastern (9:00 Central) is inside both kitchens' 9-10 hours", () => {
    // 15:00Z = 10:00 Eastern = 9:00 Central: inside both kitchens' 9-10 hours.
    const at = new Date("2026-01-15T15:00:00Z");
    expect(isValidDeliveryWindow([{ name: "NY", hours, timeZone: NY }], at, now)).toEqual({ ok: true });
    expect(isValidDeliveryWindow([{ name: "CHI", hours, timeZone: CHI }], at, now)).toEqual({ ok: true });
  });

  it("10:15 Eastern is past a New York kitchen's close but inside a Chicago one's hours", () => {
    const at = new Date("2026-01-15T15:15:00Z"); // 10:15 Eastern, 9:15 Central
    expect(isValidDeliveryWindow([{ name: "NY", hours, timeZone: NY }], at, now)).toEqual({
      ok: false,
      reason: "NY isn't open at that delivery time",
    });
    expect(isValidDeliveryWindow([{ name: "CHI", hours, timeZone: CHI }], at, now)).toEqual({ ok: true });
  });

  it("a kitchen with no zone is read in Chicago time (unchanged behavior)", () => {
    const at = new Date("2026-01-15T15:15:00Z"); // 9:15 Central
    expect(isValidDeliveryWindow([{ name: "K", hours }], at, now)).toEqual({ ok: true });
  });
});
