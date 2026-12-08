import { describe, expect, it } from "vitest";
import { tabLabelSize } from "./tab-label-size";

describe("tabLabelSize", () => {
  it("keeps the normal size when tabs are wide enough", () => {
    expect(tabLabelSize(393, 5)).toBe(10);
    expect(tabLabelSize(412, 7)).toBe(10);
  });

  it("shrinks for seven tabs on a 320pt screen (iPhone Display Zoom)", () => {
    expect(tabLabelSize(320, 7)).toBe(8);
  });

  it("grows a little on wide screens (tablet, unfolded, landscape)", () => {
    expect(tabLabelSize(844, 5)).toBe(13);
    expect(tabLabelSize(673, 7)).toBe(13);
    expect(tabLabelSize(599, 5)).toBe(10);
  });

  it("never goes below the minimum", () => {
    expect(tabLabelSize(240, 7)).toBe(7.5);
  });
});
