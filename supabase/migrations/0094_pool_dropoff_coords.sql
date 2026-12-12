-- Deliveries map (founder 2026-12-11): drop-off points for pool jobs.
--
-- Founder's rule: on the map, an unclaimed job's locations are approximate
-- until a driver claims it. pool_pickup_coords (0067) already rounds the
-- kitchen to 3 decimals (about 110 m) for pool viewers, and
-- pool_delivery_bundles (0072) rounds bundle drop-offs the same way. This is
-- the drop-off half for single (unbundled) jobs, so the app reads no exact
-- drop-off coordinate for a job it hasn't claimed.
--
-- Same shape and access rule as pool_pickup_coords: exact for the job's
-- active driver, rounded for an eligible pool viewer, nothing for anyone else.

create or replace function public.pool_dropoff_coords(so_ids uuid[])
returns table (suborder_id uuid, lat double precision, lng double precision)
language sql security definer set search_path = public stable
as $$
  select so.id,
         case when public.is_active_driver_for_suborder(so.id) then so.delivery_lat else round(so.delivery_lat::numeric, 3)::double precision end,
         case when public.is_active_driver_for_suborder(so.id) then so.delivery_lng else round(so.delivery_lng::numeric, 3)::double precision end
  from public.vendor_suborders so
  where so.id = any(so_ids)
    and so.delivery_lat is not null
    and so.delivery_lng is not null
    and (public.is_active_driver_for_suborder(so.id) or public.can_view_pool_suborder(so.id));
$$;

revoke execute on function public.pool_dropoff_coords(uuid[]) from anon, public;
grant execute on function public.pool_dropoff_coords(uuid[]) to authenticated;
