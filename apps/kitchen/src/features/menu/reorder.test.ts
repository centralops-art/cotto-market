import { describe, expect, it } from "vitest";
import { reorderUpdates } from "./reorder";

const list = (orders: number[]) => orders.map((sort_order, i) => ({ id: `c${i}`, sort_order }));

describe("reorderUpdates", () => {
  it("swaps neighbours and renumbers", () => {
    expect(reorderUpdates(list([0, 1, 2]), "c1", -1)).toEqual([
      { id: "c1", sort_order: 0 },
      { id: "c0", sort_order: 1 },
    ]);
  });
  it("works when sort_orders are equal (swapping values wouldn't)", () => {
    expect(reorderUpdates(list([0, 0, 0]), "c0", 1)).toEqual([
      { id: "c0", sort_order: 1 },
      { id: "c2", sort_order: 2 },
    ]);
  });
  it("does nothing past either end", () => {
    expect(reorderUpdates(list([0, 1]), "c0", -1)).toEqual([]);
    expect(reorderUpdates(list([0, 1]), "c1", 1)).toEqual([]);
    expect(reorderUpdates(list([0, 1]), "missing", 1)).toEqual([]);
  });
});
