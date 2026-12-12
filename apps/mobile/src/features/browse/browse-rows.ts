import type { VendorType } from "@cotto/shared";

// Browse as side-scrolling rows (founder 2026-12-11): Near Me, then one row
// per kitchen type, each nearest first. Near Me only holds kitchens within
// NEAR_ME_MILES. With no location at all (refused, and no saved address),
// distances are unknown: the first row becomes "All Kitchens" and every row
// is A-Z.

export const NEAR_ME_MILES = 25;

const TYPE_ROWS: { type: VendorType; title: string }[] = [
  { type: "food_truck", title: "Food Trucks" },
  { type: "farmers_market", title: "Farmers Market" },
  { type: "home_cook", title: "Home Cooks" },
  { type: "pop_up", title: "Pop Ups" },
];

export interface BrowseRowVendor {
  id: string;
  storefront_name: string;
  vendor_types: readonly string[] | null;
}

export interface BrowseRow<V> {
  key: "near_me" | VendorType;
  title: string;
  vendors: V[];
}

export function buildBrowseRows<V extends BrowseRowVendor>(vendors: V[], milesById: Map<string, number> | null): BrowseRow<V>[] {
  const miles = (v: V) => milesById?.get(v.id) ?? Infinity;
  const sorted = [...vendors].sort(
    (a, b) =>
      miles(a) - miles(b) ||
      a.storefront_name.localeCompare(b.storefront_name, undefined, {
        sensitivity: "base",
      })
  );

  const first: BrowseRow<V> = milesById
    ? {
        key: "near_me",
        title: "Near Me",
        vendors: sorted.filter((v) => miles(v) <= NEAR_ME_MILES),
      }
    : { key: "near_me", title: "All Kitchens", vendors: sorted };

  return [
    first,
    ...TYPE_ROWS.map(({ type, title }) => ({
      key: type,
      title,
      vendors: sorted.filter((v) => v.vendor_types?.includes(type)),
    })),
  ].filter((row) => row.vendors.length > 0);
}
