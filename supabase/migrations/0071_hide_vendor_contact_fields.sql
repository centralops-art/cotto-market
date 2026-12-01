-- 0071: hide a kitchen's contact and location fields from customers and the
-- public (HANDOFF.md §47 A / §48 B, stage 2). Until now anyone, signed in or
-- not, could read the phone, email, website, city, state and ZIP of every
-- active vendor. City, state and ZIP are hidden too (founder, 2026-11-23).
--
-- READ permission only: INSERT/UPDATE grants, the vendor guard triggers and
-- RLS are untouched, so vendors keep editing everything they can edit today.
-- They read their own full row through my_vendor() (0067); the admin app and
-- edge functions use the service role. No app screen, database function or
-- policy reads these columns with a user's login (checked 2026-11-30).
--
-- BREAKS iOS 12 / Android vc 10 and older: they select these columns, so
-- Browse, search, favorites and storefronts fail there. Held until iOS 13 /
-- Android vc 11 passed the gate test (2026-11-30) and the founder confirmed
-- every tester had updated.
--
-- Still readable by app users: id, owner_profile_id, region_id,
-- storefront_name, tagline, vendor_types, header_image_url, theme_palette,
-- layout_style, hours, social_links, status, search_tsv (name + tagline).

revoke select (
  phone, email, website, description, city, state, zip, slug,
  preorder_hours, published_at, created_at, updated_at
) on public.vendors from anon, authenticated;
