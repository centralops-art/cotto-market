import { describe, expect, it } from "vitest";
import { bucketFor, dateInZone, fillSeries, periodStart, type KitchenStats } from "./analytics";

function stats(partial: Partial<KitchenStats>): KitchenStats {
  return {
    vendor_id: "v",
    time_zone: "America/Chicago",
    days: 30,
    bucket: "week",
    since: null,
    totals: { orders: 0, sales_cents: 0, avg_order_cents: 0, pickup_orders: 0, delivery_orders: 0 },
    refunded_orders: 0,
    series: [],
    top_dishes: [],
    customers: { total: 0, new: 0, returning: 0, repeat: 0 },
    reviews: { count: 0, average: null, in_window: 0 },
    recent_reviews: [],
    favorites: { kitchen: 0, dishes: 0 },
    ...partial,
  };
}

describe("periodStart", () => {
  it("weeks start on Monday", () => {
    expect(periodStart("2026-12-05", "week")).toBe("2026-11-30"); // Saturday
    expect(periodStart("2026-11-30", "week")).toBe("2026-11-30"); // Monday
    expect(periodStart("2026-12-06", "week")).toBe("2026-11-30"); // Sunday
  });
  it("months start on the 1st", () => {
    expect(periodStart("2026-12-05", "month")).toBe("2026-12-01");
  });
});

describe("dateInZone", () => {
  it("uses the kitchen's calendar date", () => {
    // 03:00 UTC on Dec 5 is still Dec 4 in Chicago.
    expect(dateInZone("2026-12-05T03:00:00Z", "America/Chicago")).toBe("2026-12-04");
  });
});

describe("bucketFor", () => {
  it("weeks up to 90 days, months beyond", () => {
    expect(bucketFor(7)).toBe("week");
    expect(bucketFor(90)).toBe("week");
    expect(bucketFor(365)).toBe("month");
    expect(bucketFor(null)).toBe("month");
  });
});

describe("fillSeries", () => {
  it("fills quiet weeks with zeros from the window start to today", () => {
    const s = stats({
      since: "2026-11-06T06:00:00Z", // Nov 6, Chicago midnight
      series: [{ period_start: "2026-11-16", orders: 2, sales_cents: 3000 }],
    });
    const out = fillSeries(s, "2026-12-05");
    expect(out.map((p) => p.period_start)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(out[2]).toEqual({ period_start: "2026-11-16", orders: 2, sales_cents: 3000 });
    expect(out[0].orders).toBe(0);
  });
  it("all time starts at the first sale, by month, across a year end", () => {
    const s = stats({
      days: null,
      bucket: "month",
      series: [{ period_start: "2026-11-01", orders: 1, sales_cents: 100 }],
    });
    expect(fillSeries(s, "2027-01-15").map((p) => p.period_start)).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
  });
  it("all time with no sales is empty", () => {
    expect(fillSeries(stats({ days: null, bucket: "month" }), "2026-12-05")).toEqual([]);
  });
});
