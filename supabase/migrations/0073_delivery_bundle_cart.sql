-- 0073: the cart a bundle was checked out from (HANDOFF.md §40, step 4).
--
-- Bundle checkout creates one order per kitchen, all pending at once, so
-- those orders can't carry cart_id: 0027 allows only one pending order per
-- cart. The bundle carries it instead, with the same rule: at most one
-- pending bundle per cart. Checkout cancels a stale pending order or bundle
-- on the cart before starting a new one; this is the backstop for a true
-- concurrent double-tap. Paid bundles use it to clear their kitchens'
-- items from the cart.

alter table public.delivery_bundles
  add column cart_id uuid references public.carts (id) on delete set null;

create unique index delivery_bundles_cart_id_pending_unique
  on public.delivery_bundles (cart_id) where status = 'pending_payment';
