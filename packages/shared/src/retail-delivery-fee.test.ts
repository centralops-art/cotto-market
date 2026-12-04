import { describe, expect, it } from "vitest";
import { retailDeliveryFeeCents, retailDeliveryFeeLabel, type RdfStateSettings } from "./retail-delivery-fee";

const CO: RdfStateSettings = {
  code: "CO",
  name: "Colorado",
  rdf_cents: 29,
  rdf_exempt_rule: "all_items_exempt",
  rdf_min_order_cents: 0,
  rdf_effective_from: "2026-07-01",
};
const MN: RdfStateSettings = {
  code: "MN",
  name: "Minnesota",
  rdf_cents: 50,
  rdf_exempt_rule: "food",
  rdf_min_order_cents: 10000,
  rdf_effective_from: "2026-07-01",
};
const order = { subtotalCents: 2500, taxCents: 200, deliveryDate: "2026-12-04" };

describe("retailDeliveryFeeCents", () => {
  it("no state row or no fee: 0", () => {
    expect(retailDeliveryFeeCents(null, order)).toBe(0);
    expect(retailDeliveryFeeCents({ ...CO, rdf_cents: 0 }, order)).toBe(0);
  });

  it("not switched on until an effective date is set", () => {
    expect(retailDeliveryFeeCents({ ...CO, rdf_effective_from: null }, order)).toBe(0);
  });

  it("starts on the effective date, not before", () => {
    expect(retailDeliveryFeeCents({ ...CO, rdf_effective_from: "2026-12-05" }, order)).toBe(0);
    expect(retailDeliveryFeeCents({ ...CO, rdf_effective_from: "2026-12-04" }, order)).toBe(29);
  });

  it("Colorado style: charged when any item is taxed", () => {
    expect(retailDeliveryFeeCents(CO, order)).toBe(29);
  });

  it("Colorado style: exempt when the whole delivery is tax exempt", () => {
    expect(retailDeliveryFeeCents(CO, { ...order, taxCents: 0 })).toBe(0);
  });

  it("Minnesota style: food is exempt even over the minimum", () => {
    expect(retailDeliveryFeeCents(MN, { ...order, subtotalCents: 15000 })).toBe(0);
  });

  it("minimum order applies before the rule", () => {
    const s = { ...MN, rdf_exempt_rule: "none" };
    expect(retailDeliveryFeeCents(s, { ...order, subtotalCents: 9999 })).toBe(0);
    expect(retailDeliveryFeeCents(s, { ...order, subtotalCents: 10000 })).toBe(50);
  });

  it("an unknown rule charges nothing", () => {
    expect(retailDeliveryFeeCents({ ...CO, rdf_exempt_rule: "mystery" }, order)).toBe(0);
  });
});

describe("retailDeliveryFeeLabel", () => {
  it("names the state", () => {
    expect(retailDeliveryFeeLabel("Colorado")).toBe("Colorado retail delivery fee");
  });
});
