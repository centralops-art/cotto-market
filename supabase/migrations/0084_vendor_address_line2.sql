-- 0084: a second address line for kitchens (apartment, suite or unit),
-- HANDOFF.md §61 group C. Founder, 2026-12-06.
--
-- Private like address_line1: NOT added to the vendors column grant
-- (0068/0071), so anon/authenticated can't select it directly. The cook
-- reads it through my_vendor() (select *, picks the new column up on its
-- own); everyone else only through the two address functions below, which
-- return it under exactly the same rules as the street line.
--
-- Writes: the owner already has UPDATE on vendors and guard_vendor_owner_update
-- (0065) doesn't restrict address columns, so nothing to change there.
--
-- Both functions get a new output column, which CREATE OR REPLACE can't do,
-- so they are dropped and recreated (same bodies as 0067 / 0081 otherwise,
-- same grants). Old app builds read the result by column name and ignore the
-- extra field.

alter table public.vendors
  add column address_line2 text
  constraint vendors_address_line2_length check (address_line2 is null or char_length(address_line2) <= 60);

comment on column public.vendors.address_line2 is
  'Apartment, suite or unit. Private like address_line1 (not in the select grant); read via my_vendor(), suborder_pickup_location(), vendor_public_address().';

-- Pickup address for one suborder (0067).
drop function public.suborder_pickup_location(uuid);
create function public.suborder_pickup_location(so_id uuid)
returns table (address_line1 text, address_line2 text, city text, state text, zip text, lat double precision, lng double precision)
language sql security definer set search_path = public stable
as $$
  select v.address_line1, v.address_line2, v.city, v.state, v.zip, v.lat, v.lng
  from public.vendor_suborders so
  join public.vendors v on v.id = so.vendor_id
  join public.orders o on o.id = so.order_id
  where so.id = so_id
    and (
      (o.customer_profile_id = auth.uid() and o.status in ('paid', 'partially_refunded'))
      or public.is_active_driver_for_suborder(so.id)
      or v.owner_profile_id = auth.uid()
      or public.is_ops_admin()
    );
$$;
revoke execute on function public.suborder_pickup_location(uuid) from anon, public;
grant execute on function public.suborder_pickup_location(uuid) to authenticated;

-- A kitchen's address on its storefront, when it shows it (0081).
drop function public.vendor_public_address(uuid);
create function public.vendor_public_address(p_vendor_id uuid)
returns table (address_line1 text, address_line2 text, city text, state text, zip text, lat double precision, lng double precision)
language sql stable security definer set search_path = public
as $$
  select v.address_line1, v.address_line2, v.city, v.state, v.zip, v.lat, v.lng
  from public.vendors v
  where v.id = p_vendor_id
    and v.status = 'active'
    and v.deleted_at is null
    and v.address_line1 is not null
    and public.vendor_shows_address(v.show_address, v.vendor_types);
$$;
revoke execute on function public.vendor_public_address(uuid) from public;
grant execute on function public.vendor_public_address(uuid) to anon, authenticated;
