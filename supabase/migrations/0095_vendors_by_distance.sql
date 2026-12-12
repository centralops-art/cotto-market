-- Browse rows sorted by distance (founder 2026-12-11): Near Me (within 25
-- miles) and one row per kitchen type, nearest first.
--
-- Kitchen coordinates stay private (§44, 0068). Like vendors_within_miles
-- (0076), the distance is measured to the kitchen's point rounded to 2
-- decimals (about 0.7 mi), and the answer is rounded to 0.1 mi, so this says
-- no more about where a kitchen is than the 5/10/25-mile filter already does.

create or replace function public.vendors_by_distance(p_lat double precision, p_lng double precision)
returns table (vendor_id uuid, miles double precision)
language sql stable security definer set search_path = public
as $$
  select v.id,
         round((3958.8 * 2 * asin(least(1, sqrt(
           power(sin(radians(k.lat - p_lat) / 2), 2)
           + cos(radians(p_lat)) * cos(radians(k.lat)) * power(sin(radians(k.lng - p_lng) / 2), 2)
         ))))::numeric, 1)::double precision
  from public.vendors v
  cross join lateral (
    select round(v.lat::numeric, 2)::double precision as lat, round(v.lng::numeric, 2)::double precision as lng
  ) k
  where p_lat between -90 and 90
    and p_lng between -180 and 180
    and v.status = 'active'
    and v.deleted_at is null
    and v.lat is not null
    and v.lng is not null;
$$;

-- Browse works signed out, so anon keeps it (same as vendors_within_miles).
revoke execute on function public.vendors_by_distance(double precision, double precision) from public;
grant execute on function public.vendors_by_distance(double precision, double precision) to anon, authenticated;
