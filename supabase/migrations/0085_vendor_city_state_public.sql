-- 0085: customers can see a kitchen's city and state again (HANDOFF.md §61
-- group D). Founder, 2026-12-06: Browse shows "City, ST" on every kitchen
-- card, home cooks included, and filters by state, region and city. This
-- undoes only the city/state part of 0071 (founder, 2026-11-23).
--
-- Still private: street (address_line1/2), ZIP, exact coordinates, phone,
-- email, website (0068/0071). A city and state are a general area.
--
-- READ only, additive: older app builds don't select these columns, so
-- nothing changes for them.

grant select (city, state) on public.vendors to anon, authenticated;
