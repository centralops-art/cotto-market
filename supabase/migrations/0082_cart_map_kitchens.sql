-- 0082: points for the cart map (HANDOFF.md §58 group 7 part B).
--
-- For each kitchen in the caller's own cart: an exact point when the
-- kitchen shows its address (0081), otherwise a point rounded to 2 decimals
-- (~0.7 mi north-south, ~0.5 mi east-west here), the same precision the
-- browse distance filter already allows (0076). The app draws a rounded
-- point as a shaded area, not a pin (founder's choice). Never the street.
--
-- Additive: older app builds don't call it.

create or replace function public.cart_map_kitchens(p_cart_id uuid)
returns table (vendor_id uuid, storefront_name text, lat double precision, lng double precision, exact boolean)
language sql stable security definer set search_path = public
as $$
  select v.id,
         v.storefront_name,
         case when x.shown then v.lat else round(v.lat::numeric, 2)::double precision end,
         case when x.shown then v.lng else round(v.lng::numeric, 2)::double precision end,
         x.shown
  from public.vendors v
  cross join lateral (select public.vendor_shows_address(v.show_address, v.vendor_types) as shown) x
  where v.id in (
      select ci.vendor_id
      from public.cart_items ci
      join public.carts c on c.id = ci.cart_id
      where c.id = p_cart_id and c.profile_id = auth.uid()
    )
    and v.status = 'active'
    and v.deleted_at is null
    and v.lat is not null
    and v.lng is not null;
$$;

revoke execute on function public.cart_map_kitchens(uuid) from public, anon;
grant execute on function public.cart_map_kitchens(uuid) to authenticated;
