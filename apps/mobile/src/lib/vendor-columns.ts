// Vendor columns the customer screens read (HANDOFF.md §44, §47 A, §48). Only
// what those screens show or filter on (food_tags since 0087, §63): selecting a column that isn't granted
// to app users (or "*") fails the whole query. Contact and location columns
// are left out so they can be locked once testers are on a build with this
// list. Use my_vendor() for the cook's own row, suborder_pickup_location()
// for an order's pickup address, and pool_pickup_coords() for drivers.
export const PUBLIC_VENDOR_COLUMNS =
  "id, owner_profile_id, region_id, storefront_name, tagline, vendor_types, header_image_url, theme_palette, layout_style, hours, social_links, status, food_tags" as const;

// Browse also reads the kitchen's city and state, readable again since 0085
// (§61 group D). Kept to Browse so the other screens don't depend on 0085.
export const BROWSE_VENDOR_COLUMNS = `${PUBLIC_VENDOR_COLUMNS}, city, state` as const;
