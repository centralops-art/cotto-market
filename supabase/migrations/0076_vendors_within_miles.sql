-- 0076: browse distance filter (HANDOFF.md §50 step 5, founder decision 4).
--
-- Customers see every vendor; this lets them narrow the list to kitchens
-- within 5, 10 or 25 miles of where they are. Kitchen coordinates stay
-- private (0068/0071, §44), so the distance is worked out here and only the
-- matching vendor ids come back, never a distance. To keep a kitchen from
-- being pinpointed by asking from several spots:
--   * only the radii 5, 10 and 25 are answered (anything else: no rows);
--   * the kitchen's coordinates are rounded to 2 decimals (~0.7 mi north-
--     south, ~0.5 mi east-west here) before measuring, about as precise as
--     the ZIP code, which is already public.
-- Straight-line (haversine) miles, not driving miles: it's a browse filter,
-- checkout still prices real routes.

create or replace function public.vendors_within_miles(p_lat double precision, p_lng double precision, p_miles integer)
returns table (vendor_id uuid)
language sql stable security definer set search_path = public
as $$
  select v.id
  from public.vendors v
  cross join lateral (
    select round(v.lat::numeric, 2)::double precision as lat, round(v.lng::numeric, 2)::double precision as lng
  ) k
  where p_miles in (5, 10, 25)
    and p_lat between -90 and 90
    and p_lng between -180 and 180
    and v.status = 'active'
    and v.deleted_at is null
    and v.lat is not null
    and v.lng is not null
    and 3958.8 * 2 * asin(least(1, sqrt(
          power(sin(radians(k.lat - p_lat) / 2), 2)
          + cos(radians(p_lat)) * cos(radians(k.lat)) * power(sin(radians(k.lng - p_lng) / 2), 2)
        ))) <= p_miles;
$$;

revoke execute on function public.vendors_within_miles(double precision, double precision, integer) from public;
grant execute on function public.vendors_within_miles(double precision, double precision, integer) to anon, authenticated;
