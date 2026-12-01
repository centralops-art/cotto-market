import { describe, expect, it } from "vitest";
import {
  generateDeliveryWindows,
  isValidDeliveryWindow,
  orderStopsFarthestFirst,
  planBundles,
} from "./bundles";
import { chicagoPartsOf, chicagoWallTimeToUTC } from "./pickup-slots";
import { defaultWeekHours, type WeekHours } from "./storefront";

// 2026-01-15 is a Thursday (CST).
const thursday = { year: 2026, month: 1, day: 15 };
const hoursOpen = (open: string, close: string): WeekHours => ({
  ...defaultWeekHours(),
  thursday: { closed: false, open, close },
});
const hhmm = (d: Date) => {
  const p = chicagoPartsOf(d);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
};
const at = (h: number, m: number) => chicagoWallTimeToUTC(2026, 1, 15, h, m);

describe("generateDeliveryWindows", () => {
  it("offers 15-minute times at least 30 minutes out", () => {
    const windows = generateDeliveryWindows([hoursOpen("09:00", "11:00")], thursday, at(9, 20));
    expect(windows.map(hhmm)).toEqual(["10:00", "10:15", "10:30", "10:45", "11:00"]);
  });

  it("includes a time exactly 30 minutes out", () => {
    const windows = generateDeliveryWindows([hoursOpen("09:00", "10:00")], thursday, at(9, 15));
    expect(windows.map(hhmm)).toEqual(["09:45", "10:00"]);
  });

  it("for a bundle, only offers times when every kitchen is open", () => {
    const windows = generateDeliveryWindows(
      [hoursOpen("09:00", "12:00"), hoursOpen("10:30", "13:00"), hoursOpen("08:00", "11:15")],
      thursday,
      at(7, 0)
    );
    expect(windows.map(hhmm)).toEqual(["10:30", "10:45", "11:00", "11:15"]);
  });

  it("offers nothing when one kitchen is closed that day", () => {
    const closed: WeekHours = { ...defaultWeekHours(), thursday: { closed: true, open: "09:00", close: "17:00" } };
    expect(generateDeliveryWindows([hoursOpen("09:00", "12:00"), closed], thursday, at(7, 0))).toEqual([]);
  });

  it("offers nothing for no kitchens", () => {
    expect(generateDeliveryWindows([], thursday, at(7, 0))).toEqual([]);
  });
});

describe("isValidDeliveryWindow", () => {
  const k = [
    { name: "Ann's", hours: hoursOpen("09:00", "12:00") },
    { name: "Bo's", hours: hoursOpen("10:00", "13:00") },
  ];

  it("accepts a time every kitchen is open, 30+ minutes out", () => {
    expect(isValidDeliveryWindow(k, at(10, 30), at(9, 0))).toEqual({ ok: true });
  });

  it("refuses a time under 30 minutes out", () => {
    expect(isValidDeliveryWindow(k, at(10, 15), at(9, 50))).toMatchObject({ ok: false });
  });

  it("refuses a time off the 15-minute step", () => {
    expect(isValidDeliveryWindow(k, at(10, 20), at(8, 0))).toMatchObject({ ok: false });
    expect(isValidDeliveryWindow(k, new Date(at(10, 30).getTime() + 1000), at(8, 0))).toMatchObject({ ok: false });
  });

  it("names the kitchen that is closed at that time", () => {
    expect(isValidDeliveryWindow(k, at(9, 30), at(8, 0))).toEqual({
      ok: false,
      reason: "Bo's isn't open at that delivery time",
    });
  });

  it("refuses an invalid date", () => {
    expect(isValidDeliveryWindow(k, new Date("nope"), at(8, 0))).toMatchObject({ ok: false });
  });

  it("agrees with generateDeliveryWindows", () => {
    const now = at(8, 40);
    const offered = new Set(generateDeliveryWindows(k.map((x) => x.hours), thursday, now).map((d) => d.getTime()));
    for (let m = 8 * 60; m <= 14 * 60; m += 15) {
      const t = at(Math.floor(m / 60), m % 60);
      expect(isValidDeliveryWindow(k, t, now).ok).toBe(offered.has(t.getTime()));
    }
  });
});

describe("orderStopsFarthestFirst", () => {
  it("sorts by direct miles, farthest first, ties by id", () => {
    const sorted = orderStopsFarthestFirst([
      { id: "b", directMiles: 3 },
      { id: "c", directMiles: 8 },
      { id: "a", directMiles: 3 },
    ]);
    expect(sorted.map((s) => s.id)).toEqual(["c", "a", "b"]);
  });
});

describe("planBundles", () => {
  // Toy route: the sum of every stop's direct miles.
  const toyRoute = (stops: { directMiles: number }[]) => stops.reduce((sum, s) => sum + s.directMiles, 0);

  it("puts everything in one bundle when the route fits", async () => {
    const orders = [
      { id: "a", directMiles: 2 },
      { id: "b", directMiles: 4 },
      { id: "c", directMiles: 3 },
    ];
    const plan = await planBundles(orders, toyRoute, 10);
    expect(plan.singles).toEqual([]);
    expect(plan.bundles).toHaveLength(1);
    expect(plan.bundles[0]!.stops.map((s) => s.id)).toEqual(["b", "c", "a"]);
    expect(plan.bundles[0]!.routeMiles).toBe(9);
  });

  it("starts a new bundle in cart order when the next order would pass the limit", async () => {
    const orders = [
      { id: "a", directMiles: 4 },
      { id: "b", directMiles: 4 },
      { id: "c", directMiles: 4 },
      { id: "d", directMiles: 4 },
    ];
    const plan = await planBundles(orders, toyRoute, 10);
    expect(plan.bundles.map((b) => b.stops.map((s) => s.id))).toEqual([["a", "b"], ["c", "d"]]);
    expect(plan.singles).toEqual([]);
  });

  it("an order left alone becomes a single delivery", async () => {
    const orders = [
      { id: "a", directMiles: 4 },
      { id: "b", directMiles: 5 },
      { id: "c", directMiles: 6 },
    ];
    const plan = await planBundles(orders, toyRoute, 10);
    expect(plan.bundles.map((b) => b.stops.map((s) => s.id))).toEqual([["b", "a"]]);
    expect(plan.singles.map((s) => s.id)).toEqual(["c"]);
  });

  it("a kitchen too far for any bundle is a single delivery", async () => {
    const orders = [
      { id: "far", directMiles: 12 },
      { id: "a", directMiles: 2 },
      { id: "b", directMiles: 3 },
    ];
    const plan = await planBundles(orders, toyRoute, 10);
    expect(plan.singles.map((s) => s.id)).toEqual(["far"]);
    expect(plan.bundles.map((b) => b.stops.map((s) => s.id))).toEqual([["b", "a"]]);
  });

  it("one opted-in order is just a single delivery, and none is nothing", async () => {
    expect(await planBundles([{ id: "a", directMiles: 2 }], toyRoute, 10)).toEqual({ bundles: [], singles: [{ id: "a", directMiles: 2 }] });
    expect(await planBundles([], toyRoute, 10)).toEqual({ bundles: [], singles: [] });
  });

  it("asks for routes in billing order and accepts an async route function", async () => {
    const asked: string[][] = [];
    await planBundles(
      [
        { id: "near", directMiles: 1 },
        { id: "far", directMiles: 5 },
      ],
      async (stops) => {
        asked.push(stops.map((s) => s.id));
        return 6;
      },
      10
    );
    expect(asked).toEqual([["far", "near"]]);
  });

  it("rejects a non-positive limit", async () => {
    await expect(planBundles([], toyRoute, 0)).rejects.toThrow();
  });
});
