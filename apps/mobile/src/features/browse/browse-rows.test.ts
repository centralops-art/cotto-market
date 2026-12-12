import { describe, expect, it } from "vitest";
import { buildBrowseRows, type BrowseRowVendor } from "./browse-rows";

const v = (id: string, name: string, types: BrowseRowVendor["vendor_types"]): BrowseRowVendor => ({
  id,
  storefront_name: name,
  vendor_types: types,
});

const truckFar = v("1", "Zed's Truck", ["food_truck"]);
const truckNear = v("2", "Alpha Truck", ["food_truck"]);
const cookAndPopUp = v("3", "Bea's Kitchen", ["home_cook", "pop_up"]);
const market = v("4", "Market Stand", ["farmers_market"]);
const all = [truckFar, truckNear, cookAndPopUp, market];

describe("buildBrowseRows", () => {
  it("sorts every row nearest first and keeps Near Me within 25 miles", () => {
    const miles = new Map([
      ["1", 30],
      ["2", 1.2],
      ["3", 4],
      ["4", 25],
    ]);
    const rows = buildBrowseRows(all, miles);
    expect(rows.map((r) => r.title)).toEqual(["Near Me", "Food Trucks", "Farmers Market", "Home Cooks", "Pop Ups"]);
    expect(rows[0].vendors.map((x) => x.id)).toEqual(["2", "3", "4"]);
    expect(rows[1].vendors.map((x) => x.id)).toEqual(["2", "1"]);
  });

  it("puts kitchens with no known distance last, A-Z, and out of Near Me", () => {
    const rows = buildBrowseRows(all, new Map([["1", 3]]));
    expect(rows[0].vendors.map((x) => x.id)).toEqual(["1"]);
    expect(rows[1].vendors.map((x) => x.id)).toEqual(["1", "2"]);
  });

  it("without a location, the first row is All Kitchens, A-Z", () => {
    const rows = buildBrowseRows(all, null);
    expect(rows[0].title).toBe("All Kitchens");
    expect(rows[0].vendors.map((x) => x.storefront_name)).toEqual([
      "Alpha Truck",
      "Bea's Kitchen",
      "Market Stand",
      "Zed's Truck",
    ]);
  });

  it("drops empty rows", () => {
    const rows = buildBrowseRows([truckNear], new Map([["2", 50]]));
    expect(rows.map((r) => r.title)).toEqual(["Food Trucks"]);
  });
});
