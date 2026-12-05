-- 0081: kitchens choose whether customers see their street address
-- (HANDOFF.md §58 group 7, founder answer 3).
--
-- show_address is null until the cook picks. Null means the default by type:
-- shown for every kitchen except a home-cook-only one; a home cook who is
-- also another type (food truck, pop-up, farmers market) defaults to shown.
-- Same rule as effectiveShowAddress in packages/shared; keep in step.
--
-- Additive: older app builds ignore the column. Apply BEFORE any app build or
-- dev client that selects it.
--
-- The address columns stay private (0068/0071, §44). vendor_public_address
-- hands them out only for an active kitchen that shows its address.

alter table public.vendors add column show_address boolean;

-- Since 0068 a new vendors column is unreadable until granted. The choice
-- itself is public; writing it is covered by the owner's update policy.
grant select (show_address) on public.vendors to anon, authenticated;

create or replace function public.vendor_shows_address(p_show_address boolean, p_vendor_types text[])
returns boolean
language sql immutable
as $$
  select coalesce(p_show_address, not (coalesce(p_vendor_types, '{}') <@ array['home_cook']::text[]));
$$;

create or replace function public.vendor_public_address(p_vendor_id uuid)
returns table (address_line1 text, city text, state text, zip text, lat double precision, lng double precision)
language sql stable security definer set search_path = public
as $$
  select v.address_line1, v.city, v.state, v.zip, v.lat, v.lng
  from public.vendors v
  where v.id = p_vendor_id
    and v.status = 'active'
    and v.deleted_at is null
    and v.address_line1 is not null
    and public.vendor_shows_address(v.show_address, v.vendor_types);
$$;

revoke execute on function public.vendor_public_address(uuid) from public;
grant execute on function public.vendor_public_address(uuid) to anon, authenticated;
