import { describe, expect, it } from "vitest";
import {
  calculateBundleDeliveryFee,
  calculateDeliveryFeeCents,
  calculateDeliverySplit,
  calculatePlatformFeeCents,
  calculateSubtotalCents,
  metersToMiles,
} from "./fees";

const region = { baseDeliveryFeeCents: 499, perMileFeeCents: 150, freeDeliveryMiles: 5 };

describe("calculateDeliveryFeeCents", () => {
  it("returns just the base fee at zero miles", () => {
    expect(calculateDeliveryFeeCents(region, 0)).toBe(499);
  });

  it("returns just the base fee for any distance within the free radius", () => {
    expect(calculateDeliveryFeeCents(region, 3)).toBe(499);
    expect(calculateDeliveryFeeCents(region, 5)).toBe(499);
  });

  it("charges per-mile only for the portion beyond the free radius", () => {
    // 8 one-way miles, 5 free -> 3 billable miles
    expect(calculateDeliveryFeeCents(region, 8)).toBe(499 + 3 * 150);
  });

  it("handles a very long distance", () => {
    expect(calculateDeliveryFeeCents(region, 55)).toBe(499 + 50 * 150);
  });

  it("rejects negative distance", () => {
    expect(() => calculateDeliveryFeeCents(region, -1)).toThrow();
  });

  it("a zero free-mile radius behaves like the old from-mile-zero pricing", () => {
    const noFreeRadius = { ...region, freeDeliveryMiles: 0 };
    expect(calculateDeliveryFeeCents(noFreeRadius, 4)).toBe(499 + 4 * 150);
  });
});

describe("calculateBundleDeliveryFee", () => {
  const bundleRegion = { ...region, stopFeeCents: 250 };

  it("founder's worked example: A 4 mi away, B 3 mi the opposite way, 10 mi route -> $16.49", () => {
    const fee = calculateBundleDeliveryFee(bundleRegion, { routeMiles: 10, firstStopDirectMiles: 4, stopCount: 2 });
    expect(fee).toEqual({
      baseDeliveryFeeCents: 499,
      firstStopBillableMiles: 0,
      extraRouteMiles: 6,
      distanceFeeCents: 900,
      stopFeesCents: 250,
      deliveryFeeCents: 1649,
    });
  });

  it("charges the farthest kitchen's miles past the free radius plus every extra route mile", () => {
    // Farthest 8 mi (3 billable) + 2 extra route miles = 5 miles, 3 stops.
    const fee = calculateBundleDeliveryFee(bundleRegion, { routeMiles: 10, firstStopDirectMiles: 8, stopCount: 3 });
    expect(fee.distanceFeeCents).toBe(5 * 150);
    expect(fee.stopFeesCents).toBe(2 * 250);
    expect(fee.deliveryFeeCents).toBe(499 + 750 + 500);
  });

  it("gives no free miles to the extra stops even when everything is close", () => {
    // Both kitchens within 5 mi, but the detour adds 3 mi.
    const fee = calculateBundleDeliveryFee(bundleRegion, { routeMiles: 5, firstStopDirectMiles: 2, stopCount: 2 });
    expect(fee.deliveryFeeCents).toBe(499 + 3 * 150 + 250);
  });

  it("a one-stop bundle costs exactly a normal single delivery", () => {
    for (const miles of [0, 3, 5, 7.3, 12]) {
      const fee = calculateBundleDeliveryFee(bundleRegion, { routeMiles: miles, firstStopDirectMiles: miles, stopCount: 1 });
      expect(fee.deliveryFeeCents).toBe(calculateDeliveryFeeCents(region, miles));
    }
  });

  it("rounds the distance fee once, not per part", () => {
    // 0.33 + 0.33 billable miles at 150c: once = round(99) = 99; per part would be 50 + 50.
    const fee = calculateBundleDeliveryFee(bundleRegion, { routeMiles: 5.66, firstStopDirectMiles: 5.33, stopCount: 2 });
    expect(fee.distanceFeeCents).toBe(99);
  });

  it("treats a route slightly shorter than the direct leg as no extra miles", () => {
    const fee = calculateBundleDeliveryFee(bundleRegion, { routeMiles: 6.9, firstStopDirectMiles: 7, stopCount: 2 });
    expect(fee.extraRouteMiles).toBe(0);
    expect(fee.deliveryFeeCents).toBe(499 + 300 + 250);
  });

  it("rejects bad input", () => {
    expect(() => calculateBundleDeliveryFee(bundleRegion, { routeMiles: -1, firstStopDirectMiles: 0, stopCount: 1 })).toThrow();
    expect(() => calculateBundleDeliveryFee(bundleRegion, { routeMiles: 1, firstStopDirectMiles: 1, stopCount: 0 })).toThrow();
    expect(() => calculateBundleDeliveryFee({ ...bundleRegion, stopFeeCents: 2.5 }, { routeMiles: 1, firstStopDirectMiles: 1, stopCount: 2 })).toThrow();
  });
});

describe("calculatePlatformFeeCents", () => {
  it("computes 8% of subtotal", () => {
    expect(calculatePlatformFeeCents(2500, 8)).toBe(200);
  });

  it("computes 0% for a free-trial vendor override", () => {
    expect(calculatePlatformFeeCents(2500, 0)).toBe(0);
  });
});

describe("calculateDeliverySplit", () => {
  it("splits 80/20 by default", () => {
    const result = calculateDeliverySplit(1000, 80);
    expect(result).toEqual({ driverPayoutCents: 800, cottoDeliveryFeeCents: 200 });
  });

  it("splits 75/25 when region setting changes", () => {
    const result = calculateDeliverySplit(1000, 75);
    expect(result).toEqual({ driverPayoutCents: 750, cottoDeliveryFeeCents: 250 });
  });

  it("driver and cotto slices always sum to the total delivery fee", () => {
    const result = calculateDeliverySplit(499, 80);
    expect(result.driverPayoutCents + result.cottoDeliveryFeeCents).toBe(499);
  });
});

describe("metersToMiles", () => {
  it("returns 0 for a zero-distance Mapbox result", () => {
    expect(metersToMiles(0)).toBe(0);
  });

  it("converts one-way meters to one-way miles", () => {
    expect(metersToMiles(1609.344)).toBeCloseTo(1, 5);
  });

  it("handles a very long distance", () => {
    expect(metersToMiles(80467.2)).toBeCloseTo(50, 3);
  });

  it("rejects negative distance", () => {
    expect(() => metersToMiles(-1)).toThrow();
  });
});

describe("calculateSubtotalCents", () => {
  it("sums unit price * quantity across lines", () => {
    expect(
      calculateSubtotalCents([
        { unitPriceCents: 500, quantity: 2 },
        { unitPriceCents: 1200, quantity: 1 },
      ])
    ).toBe(2200);
  });

  it("returns 0 for an empty cart", () => {
    expect(calculateSubtotalCents([])).toBe(0);
  });

  it("rejects a zero or negative quantity", () => {
    expect(() => calculateSubtotalCents([{ unitPriceCents: 500, quantity: 0 }])).toThrow();
  });
});
