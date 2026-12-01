-- 0072: bundled delivery, database layer (HANDOFF.md §40, build step 1).
--
-- A customer can bundle several kitchens' delivery orders into one trip: one
-- driver picks up from every kitchen and delivers once. Each kitchen is still
-- its own order with one suborder (Direct charges, §39); the bundle sits above
-- those suborders and holds the one delivery fee, the one platform delivery
-- PaymentIntent and the one driver payout.
--
-- Founder decisions this encodes (§40, 2026-12-01):
--   * New region settings: stop fee (default $2.50) and max bundle route
--     miles (default 10), edited in admin.
--   * Delivery can be scheduled (vendor_suborders.delivery_window_at): required
--     for a bundled stop, optional for a single delivery (null = ASAP).
--   * Drivers can claim a bundle as soon as the FIRST kitchen is ready. The
--     claim covers every stop at once, all or nothing. Stops that become
--     ready later move straight to 'claimed'.
--   * One payout for the whole bundle, split at claim time with the region's
--     current delivery_payout_split_pct (same rule as single deliveries).
--   * A claim can only be released before any stop is picked up.
--
-- Inert until bundle checkout ships (build step 4): no delivery_bundles rows
-- exist before then, so every existing flow behaves exactly as before.
--
-- Claims model: one delivery_bundle_claims row per claim of a bundle (driver,
-- payout, transfer), plus one ordinary delivery_claims row per stop linked to
-- it, with payout 0. The per-stop rows keep everything keyed on
-- delivery_claims.vendor_suborder_id working unchanged for bundled stops:
-- is_active_driver_for_suborder (RLS, pickup address, messaging), driver name
-- shown to the customer, and the one-active-claim-per-suborder unique index.
--
-- Dispatch events for bundled stops stay keyed per suborder (the customer
-- chooses pickup or refund per kitchen). Every stop's delivery_cycle is kept
-- equal to its bundle's, so the existing per-suborder cycle checks still work.

-- ---------------------------------------------------------------------------
-- Region settings
-- ---------------------------------------------------------------------------

alter table public.regions
  add column stop_fee_cents integer not null default 250
    check (stop_fee_cents >= 0),
  add column max_bundle_route_miles numeric not null default 10
    check (max_bundle_route_miles > 0);

comment on column public.regions.stop_fee_cents is
  'Bundled delivery: fee added for each stop after the first (§40).';
comment on column public.regions.max_bundle_route_miles is
  'Bundled delivery: longest allowed route, farthest kitchen -> closer kitchens -> customer (§40).';

-- ---------------------------------------------------------------------------
-- Bundles
-- ---------------------------------------------------------------------------

create type public.delivery_bundle_status as enum (
  'pending_payment', -- created at checkout, delivery PI not yet captured
  'active',          -- paid; in the pool or claimed
  'delivered',       -- every remaining stop delivered
  'cancelled'        -- payment failed / abandoned, or every stop cancelled
);

create table public.delivery_bundles (
  id uuid primary key default gen_random_uuid(),
  customer_profile_id uuid not null references public.profiles (id) on delete restrict,
  region_id uuid not null references public.regions (id) on delete restrict,
  status public.delivery_bundle_status not null default 'pending_payment',
  -- When every kitchen should have the food ready for the driver.
  delivery_window_at timestamptz not null,
  delivery_address jsonb not null,
  delivery_lat double precision not null,
  delivery_lng double precision not null,
  delivery_instructions text,

  -- Route and price, snapshotted at checkout (and on re-pricing) so later
  -- region-setting changes never rewrite history.
  route_miles numeric not null check (route_miles >= 0),
  first_stop_direct_miles numeric not null check (first_stop_direct_miles >= 0),
  base_delivery_fee_cents integer not null check (base_delivery_fee_cents >= 0),
  per_mile_fee_cents integer not null check (per_mile_fee_cents >= 0),
  free_delivery_miles numeric not null check (free_delivery_miles >= 0),
  stop_fee_cents integer not null check (stop_fee_cents >= 0),
  max_bundle_route_miles numeric not null check (max_bundle_route_miles > 0),
  distance_fee_cents integer not null check (distance_fee_cents >= 0),
  stop_fees_cents integer not null check (stop_fees_cents >= 0),
  -- Current bundle fee (drops when a stop is removed and the route re-priced).
  delivery_fee_cents integer not null check (delivery_fee_cents >= 0),
  -- What was captured on the delivery PaymentIntent, and refunded since.
  charged_delivery_fee_cents integer check (charged_delivery_fee_cents >= 0),
  refunded_delivery_fee_cents integer not null default 0 check (refunded_delivery_fee_cents >= 0),
  delivery_payment_intent_id text,

  -- Scopes the unclaimed-fallback clocks; kept equal on every stop.
  delivery_cycle integer not null default 1,
  -- Start of the unclaimed-fallback clock: the later of the window and the
  -- first stop becoming ready; reset to the later of the window and now() on
  -- every release.
  pool_clock_started_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index delivery_bundles_customer_profile_id_idx on public.delivery_bundles (customer_profile_id);
create index delivery_bundles_region_status_idx on public.delivery_bundles (region_id, status);
create unique index delivery_bundles_delivery_payment_intent_id_key
  on public.delivery_bundles (delivery_payment_intent_id)
  where delivery_payment_intent_id is not null;

create trigger set_updated_at before update on public.delivery_bundles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Suborders: scheduled delivery + bundle membership
-- ---------------------------------------------------------------------------

alter table public.vendor_suborders
  -- When the kitchen should have a scheduled delivery ready for the driver.
  -- Null = ASAP (every delivery before this migration).
  add column delivery_window_at timestamptz,
  add column delivery_bundle_id uuid references public.delivery_bundles (id) on delete restrict,
  -- Billing order within the bundle: 1 = farthest kitchen from the customer.
  -- Drivers may drive the stops in any order.
  add column bundle_stop_index smallint check (bundle_stop_index >= 1),
  add constraint vendor_suborders_window_is_delivery
    check (delivery_window_at is null or fulfillment = 'delivery'),
  add constraint vendor_suborders_bundle_is_scheduled_delivery
    check (delivery_bundle_id is null or (fulfillment = 'delivery' and delivery_window_at is not null and bundle_stop_index is not null));

create index vendor_suborders_delivery_bundle_id_idx
  on public.vendor_suborders (delivery_bundle_id)
  where delivery_bundle_id is not null;

create unique index vendor_suborders_bundle_stop_index_key
  on public.vendor_suborders (delivery_bundle_id, bundle_stop_index)
  where delivery_bundle_id is not null;

comment on column public.vendor_suborders.delivery_window_at is
  'Scheduled delivery: when the food should be ready for the driver. Null = ASAP.';
comment on column public.vendor_suborders.delivery_bundle_id is
  'Bundled delivery (§40). The delivery fee and payout live on the bundle; a bundled stop''s own delivery_fee_cents is 0.';

-- A stop must belong to the bundle's customer and region. Checked whenever a
-- suborder joins a bundle (server-side code is the only writer, see the
-- guard below, but this keeps the invariant in the database).
create or replace function public.validate_bundle_stop()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_bundle public.delivery_bundles;
  v_order public.orders;
begin
  if new.delivery_bundle_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.delivery_bundle_id is not distinct from old.delivery_bundle_id then
    return new;
  end if;

  select * into v_bundle from public.delivery_bundles where id = new.delivery_bundle_id;
  select * into v_order from public.orders where id = new.order_id;

  if v_order.customer_profile_id is distinct from v_bundle.customer_profile_id then
    raise exception 'A bundled order must belong to the bundle''s customer';
  end if;
  if v_order.region_id is distinct from v_bundle.region_id then
    raise exception 'A bundled order must be in the bundle''s region';
  end if;
  if new.delivery_window_at is distinct from v_bundle.delivery_window_at then
    raise exception 'A bundled order must have the bundle''s delivery time';
  end if;
  return new;
end;
$$;

create trigger validate_bundle_stop before insert or update of delivery_bundle_id on public.vendor_suborders
  for each row execute function public.validate_bundle_stop();

-- Cooks can UPDATE their own suborders (status), so the new columns join the
-- server-only list from 0063.
create or replace function public.guard_suborder_payment_columns()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.charge_model is distinct from old.charge_model
     or new.stripe_account_id is distinct from old.stripe_account_id
     or new.stripe_payment_intent_id is distinct from old.stripe_payment_intent_id
     or new.stripe_application_fee_id is distinct from old.stripe_application_fee_id
     or new.delivery_payment_intent_id is distinct from old.delivery_payment_intent_id
     -- 0072
     or new.delivery_window_at is distinct from old.delivery_window_at
     or new.delivery_bundle_id is distinct from old.delivery_bundle_id
     or new.bundle_stop_index is distinct from old.bundle_stop_index then
    raise exception 'Payment and delivery-schedule columns on vendor_suborders can only be set by the server';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bundle claims
-- ---------------------------------------------------------------------------

create table public.delivery_bundle_claims (
  id uuid primary key default gen_random_uuid(),
  delivery_bundle_id uuid not null references public.delivery_bundles (id) on delete cascade,
  driver_vendor_id uuid not null references public.vendors (id) on delete restrict,
  driver_team_member_id uuid references public.vendor_team_members (id) on delete set null,
  driver_display_name text,
  claimed_at timestamptz not null default now(),
  released_at timestamptz,
  release_reason text,
  delivered_at timestamptz,
  -- Whole-bundle payout, split at claim time (fees.ts::calculateDeliverySplit
  -- rule). Lowered when a stop is cancelled before delivery (§40).
  driver_payout_cents integer not null check (driver_payout_cents >= 0),
  cotto_delivery_fee_cents integer not null check (cotto_delivery_fee_cents >= 0),
  delivery_payout_split_pct numeric not null check (delivery_payout_split_pct between 0 and 100),
  stripe_transfer_id text,
  stuck_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index delivery_bundle_claims_bundle_id_idx on public.delivery_bundle_claims (delivery_bundle_id);
create index delivery_bundle_claims_driver_vendor_id_idx on public.delivery_bundle_claims (driver_vendor_id);
create unique index delivery_bundle_claims_one_active_per_bundle_uidx
  on public.delivery_bundle_claims (delivery_bundle_id) where released_at is null;

create trigger set_updated_at before update on public.delivery_bundle_claims
  for each row execute function public.set_updated_at();

alter table public.delivery_claims
  add column delivery_bundle_claim_id uuid references public.delivery_bundle_claims (id) on delete cascade;

create index delivery_claims_delivery_bundle_claim_id_idx
  on public.delivery_claims (delivery_bundle_claim_id)
  where delivery_bundle_claim_id is not null;

comment on column public.delivery_claims.delivery_bundle_claim_id is
  'Per-stop claim row of a bundle claim. Its payout columns are 0; the payout is on the bundle claim.';

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_customer_of_bundle(b_id uuid)
returns boolean
language sql security definer set search_path = public stable
as $$
  select exists (
    select 1 from public.delivery_bundles where id = b_id and customer_profile_id = auth.uid()
  );
$$;

-- The signed-in driver holds the bundle's current (or completed) claim.
create or replace function public.is_driver_of_bundle(b_id uuid)
returns boolean
language sql security definer set search_path = public stable
as $$
  select exists (
    select 1 from public.delivery_bundle_claims bc
    join public.vendors v on v.id = bc.driver_vendor_id
    where bc.delivery_bundle_id = b_id
      and bc.released_at is null
      and v.owner_profile_id = auth.uid()
  );
$$;

-- Pool rule for bundles: paid, unclaimed, at least one kitchen ready, and the
-- caller is an on-duty, delivery-active driver in the bundle's region.
create or replace function public.can_view_pool_bundle(b_id uuid)
returns boolean
language sql security definer set search_path = public stable
as $$
  select exists (
    select 1
    from public.delivery_bundles b
    join public.vendors driver_vendor on driver_vendor.owner_profile_id = auth.uid()
    join public.vendor_delivery_profiles vdp on vdp.vendor_id = driver_vendor.id
    where b.id = b_id
      and b.status = 'active'
      and driver_vendor.region_id = b.region_id
      and vdp.status = 'delivery_active'
      and vdp.on_duty = true
      and not exists (
        select 1 from public.delivery_bundle_claims bc
        where bc.delivery_bundle_id = b.id and bc.released_at is null
      )
      and exists (
        select 1 from public.vendor_suborders so
        where so.delivery_bundle_id = b.id and so.status = 'ready'
      )
  );
$$;

revoke execute on function public.is_customer_of_bundle(uuid) from anon, public;
revoke execute on function public.is_driver_of_bundle(uuid) from anon, public;
revoke execute on function public.can_view_pool_bundle(uuid) from anon, public;
grant execute on function public.is_customer_of_bundle(uuid) to authenticated, service_role;
grant execute on function public.is_driver_of_bundle(uuid) to authenticated, service_role;
grant execute on function public.can_view_pool_bundle(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS. No client writes: checkout and status changes are server-side
-- (service role) or the SECURITY DEFINER RPCs below. Pool drivers don't read
-- the bundle row (it holds the customer's address); they use
-- pool_delivery_bundles().
-- ---------------------------------------------------------------------------

alter table public.delivery_bundles enable row level security;
alter table public.delivery_bundle_claims enable row level security;

create policy delivery_bundles_select on public.delivery_bundles
  for select to authenticated
  using (
    public.is_ops_admin()
    or customer_profile_id = auth.uid()
    or public.is_driver_of_bundle(id)
  );

create policy delivery_bundle_claims_select on public.delivery_bundle_claims
  for select to authenticated
  using (
    public.is_ops_admin()
    or public.owns_vendor(driver_vendor_id)
    or public.is_customer_of_bundle(delivery_bundle_id)
  );

revoke all on public.delivery_bundles from anon;
revoke all on public.delivery_bundle_claims from anon;
revoke insert, update, delete on public.delivery_bundles from authenticated;
revoke insert, update, delete on public.delivery_bundle_claims from authenticated;
grant select on public.delivery_bundles to authenticated;
grant select on public.delivery_bundle_claims to authenticated;
grant select, insert, update, delete on public.delivery_bundles to service_role;
grant select, insert, update, delete on public.delivery_bundle_claims to service_role;

-- ---------------------------------------------------------------------------
-- Bundled stop status side effects. Named to sort after
-- guard_suborder_status_transition (triggers fire in name order), so the
-- guard has already accepted preparing -> ready and set ready_at.
-- ---------------------------------------------------------------------------

create or replace function public.sync_bundle_stop_status()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.delivery_bundle_id is null or new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'ready' then
    if exists (
      select 1 from public.delivery_bundle_claims bc
      where bc.delivery_bundle_id = new.delivery_bundle_id and bc.released_at is null
    ) then
      -- The bundle was claimed when an earlier kitchen was ready; this stop
      -- joins the claim instead of entering the pool.
      new.status := 'claimed';
    else
      update public.delivery_bundles
      set pool_clock_started_at = greatest(now(), delivery_window_at)
      where id = new.delivery_bundle_id and pool_clock_started_at is null;
    end if;
  end if;

  if new.status in ('cancelled', 'refunded') then
    -- The stop leaves the run; re-pricing and the payout change are done by
    -- the server (build step 5).
    update public.delivery_claims
    set released_at = now(), release_reason = 'stop_cancelled'
    where vendor_suborder_id = new.id and released_at is null;
  end if;

  return new;
end;
$$;

create trigger sync_bundle_stop_status before update of status on public.vendor_suborders
  for each row execute function public.sync_bundle_stop_status();

-- ---------------------------------------------------------------------------
-- Single-delivery RPCs refuse bundled stops (old app builds list ready
-- bundled stops in their pool). Bodies are 0060's / 0036's verbatim apart
-- from the lines marked "0072".
-- ---------------------------------------------------------------------------

create or replace function public.claim_delivery(so_id uuid, delivering_member_id uuid default null)
returns public.delivery_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver_vendor_id uuid;
  v_driver_region_id uuid;
  v_cook_vendor_id uuid;
  v_cook_region_id uuid;
  v_conflict_rule public.delivery_conflict_rule;
  v_split_pct numeric;
  v_delivery_fee_cents integer;
  v_driver_payout_cents integer;
  v_cotto_fee_cents integer;
  v_open_kitchen_orders integer;
  v_claim public.delivery_claims;
  v_delivery_cycle integer;
  v_pending_offer boolean;
  v_member_name text;
  v_bundle_id uuid; -- 0072
begin
  -- Caller must own an on-duty, delivery-active vendor.
  select v.id, v.region_id
    into v_driver_vendor_id, v_driver_region_id
  from public.vendors v
  join public.vendor_delivery_profiles vdp on vdp.vendor_id = v.id
  where v.owner_profile_id = auth.uid()
    and vdp.status = 'delivery_active'
    and vdp.on_duty = true
  limit 1;

  if v_driver_vendor_id is null then
    raise exception 'You must be an on-duty, delivery-active driver to claim deliveries';
  end if;

  if delivering_member_id is not null then
    v_member_name := public.approved_team_driver_name(v_driver_vendor_id, delivering_member_id);
    if v_member_name is null then
      raise exception 'That team member isn''t approved to deliver for your storefront';
    end if;
  end if;

  select so.vendor_id, cv.region_id, so.delivery_fee_cents, r.delivery_conflict_rule, r.delivery_payout_split_pct, so.delivery_cycle,
         so.delivery_bundle_id -- 0072
    into v_cook_vendor_id, v_cook_region_id, v_delivery_fee_cents, v_conflict_rule, v_split_pct, v_delivery_cycle,
         v_bundle_id -- 0072
  from public.vendor_suborders so
  join public.vendors cv on cv.id = so.vendor_id
  join public.regions r on r.id = cv.region_id
  where so.id = so_id;

  if v_cook_vendor_id is null then
    raise exception 'Suborder not found';
  end if;

  -- 0072
  if v_bundle_id is not null then
    raise exception 'This order is part of a bundled delivery. Update the app to claim bundles.';
  end if;

  if v_driver_region_id is distinct from v_cook_region_id then
    raise exception 'This order is outside your delivery region';
  end if;

  if v_conflict_rule = 'hard_block' and v_cook_vendor_id <> v_driver_vendor_id then
    select count(*) into v_open_kitchen_orders
    from public.vendor_suborders
    where vendor_id = v_driver_vendor_id
      and status in ('received', 'confirmed', 'preparing');
    if v_open_kitchen_orders > 0 then
      raise exception 'You have an open kitchen order in progress -- this region requires you to finish it before claiming a delivery';
    end if;
  end if;

  update public.vendor_suborders
  set status = 'claimed'
  where id = so_id
    and status = 'ready'
    and fulfillment = 'delivery';

  if not found then
    raise exception 'This order was just claimed by another driver';
  end if;

  v_driver_payout_cents := round(v_delivery_fee_cents * v_split_pct / 100.0)::integer;
  v_cotto_fee_cents := v_delivery_fee_cents - v_driver_payout_cents;

  insert into public.delivery_claims (
    vendor_suborder_id, driver_vendor_id, driver_payout_cents, cotto_delivery_fee_cents,
    driver_team_member_id, driver_display_name
  )
  values (
    so_id, v_driver_vendor_id, v_driver_payout_cents, v_cotto_fee_cents,
    delivering_member_id, v_member_name
  )
  returning * into v_claim;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, metadata)
  values (
    auth.uid(), 'delivery_claimed', 'vendor_suborders', so_id,
    jsonb_build_object(
      'driver_vendor_id', v_driver_vendor_id,
      'driver_payout_cents', v_driver_payout_cents,
      'claim_id', v_claim.id,
      'driver_team_member_id', delivering_member_id,
      'driver_display_name', v_member_name
    )
  );

  select exists (
    select 1 from public.delivery_dispatch_events e
    where e.vendor_suborder_id = so_id
      and e.event_type = 't2_customer_offer_sent'
      and (e.payload->>'delivery_cycle')::integer = v_delivery_cycle
  ) and not exists (
    select 1 from public.delivery_dispatch_events e
    where e.vendor_suborder_id = so_id
      and e.event_type in ('customer_chose_pickup', 'customer_chose_refund', 't3_auto_refunded')
      and (e.payload->>'delivery_cycle')::integer = v_delivery_cycle
  ) into v_pending_offer;

  if v_pending_offer then
    insert into public.delivery_dispatch_events (vendor_suborder_id, event_type, payload)
    values (so_id, 'claim_cancelled_pending_offer', jsonb_build_object('delivery_cycle', v_delivery_cycle, 'claim_id', v_claim.id));
  end if;

  return v_claim;
end;
$$;

create or replace function public.release_delivery_claim(so_id uuid, reason text)
returns public.delivery_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim public.delivery_claims;
  v_status public.suborder_status;
begin
  select dc.* into v_claim
  from public.delivery_claims dc
  where dc.vendor_suborder_id = so_id and dc.released_at is null
  for update;

  if v_claim.id is null then
    raise exception 'No active claim on this order';
  end if;

  -- 0072: a bundled stop is released with the whole bundle.
  if v_claim.delivery_bundle_claim_id is not null then
    raise exception 'This order is part of a bundled delivery; release the bundle instead';
  end if;

  if auth.role() <> 'service_role' then
    if not exists (
      select 1 from public.vendors v
      where v.id = v_claim.driver_vendor_id and v.owner_profile_id = auth.uid()
    ) then
      raise exception 'You do not have an active claim on this order';
    end if;
  end if;

  select status into v_status from public.vendor_suborders where id = so_id;
  if v_status not in ('claimed', 'en_route_to_pickup') then
    raise exception 'This claim can no longer be released -- the order has already been picked up';
  end if;

  update public.delivery_claims
  set released_at = now(), release_reason = reason
  where id = v_claim.id
  returning * into v_claim;

  update public.vendor_suborders
  set status = 'ready', ready_at = now(), delivery_cycle = delivery_cycle + 1
  where id = so_id;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, reason, metadata)
  values (
    case when auth.role() = 'service_role' then null else auth.uid() end,
    case when auth.role() = 'service_role' then 'delivery_claim_auto_released' else 'delivery_claim_released' end,
    'vendor_suborders', so_id, reason,
    jsonb_build_object('driver_vendor_id', v_claim.driver_vendor_id, 'claim_id', v_claim.id)
  );

  return v_claim;
end;
$$;

create or replace function public.set_delivery_driver(so_id uuid, delivering_member_id uuid default null)
returns public.delivery_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim public.delivery_claims;
  v_status public.suborder_status;
  v_member_name text;
begin
  select dc.* into v_claim
  from public.delivery_claims dc
  join public.vendors v on v.id = dc.driver_vendor_id
  where dc.vendor_suborder_id = so_id
    and dc.released_at is null
    and v.owner_profile_id = auth.uid();

  if v_claim.id is null then
    raise exception 'You don''t have an active claim on this delivery';
  end if;

  -- 0072: the driver of a bundle is changed for the whole bundle.
  if v_claim.delivery_bundle_claim_id is not null then
    raise exception 'This order is part of a bundled delivery; change the driver for the bundle instead';
  end if;

  select so.status into v_status from public.vendor_suborders so where so.id = so_id;
  if v_status not in ('claimed', 'en_route_to_pickup') then
    raise exception 'The driver can only be changed before pickup';
  end if;

  if delivering_member_id is not null then
    v_member_name := public.approved_team_driver_name(v_claim.driver_vendor_id, delivering_member_id);
    if v_member_name is null then
      raise exception 'That team member isn''t approved to deliver for your storefront';
    end if;
  end if;

  update public.delivery_claims
  set driver_team_member_id = delivering_member_id,
      driver_display_name = v_member_name
  where id = v_claim.id
  returning * into v_claim;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, metadata)
  values (
    auth.uid(), 'delivery_driver_changed', 'vendor_suborders', so_id,
    jsonb_build_object('claim_id', v_claim.id, 'driver_team_member_id', delivering_member_id, 'driver_display_name', v_member_name)
  );

  return v_claim;
end;
$$;

-- ---------------------------------------------------------------------------
-- claim_delivery_bundle: claim every stop of a bundle at once.
-- ---------------------------------------------------------------------------

create or replace function public.claim_delivery_bundle(p_bundle_id uuid, delivering_member_id uuid default null)
returns public.delivery_bundle_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver_vendor_id uuid;
  v_driver_region_id uuid;
  v_member_name text;
  v_bundle public.delivery_bundles;
  v_conflict_rule public.delivery_conflict_rule;
  v_split_pct numeric;
  v_open_kitchen_orders integer;
  v_driver_payout_cents integer;
  v_claim public.delivery_bundle_claims;
  v_stop record;
begin
  select v.id, v.region_id
    into v_driver_vendor_id, v_driver_region_id
  from public.vendors v
  join public.vendor_delivery_profiles vdp on vdp.vendor_id = v.id
  where v.owner_profile_id = auth.uid()
    and vdp.status = 'delivery_active'
    and vdp.on_duty = true
  limit 1;

  if v_driver_vendor_id is null then
    raise exception 'You must be an on-duty, delivery-active driver to claim deliveries';
  end if;

  if delivering_member_id is not null then
    v_member_name := public.approved_team_driver_name(v_driver_vendor_id, delivering_member_id);
    if v_member_name is null then
      raise exception 'That team member isn''t approved to deliver for your storefront';
    end if;
  end if;

  -- Row locks serialize competing claims on the same bundle; the unique
  -- index on delivery_bundle_claims backs this up.
  select * into v_bundle from public.delivery_bundles where id = p_bundle_id for update;
  if v_bundle.id is null then
    raise exception 'Bundle not found';
  end if;
  if v_bundle.status <> 'active' then
    raise exception 'This bundle is not open for delivery';
  end if;
  if v_driver_region_id is distinct from v_bundle.region_id then
    raise exception 'This bundle is outside your delivery region';
  end if;
  if exists (
    select 1 from public.delivery_bundle_claims
    where delivery_bundle_id = p_bundle_id and released_at is null
  ) then
    raise exception 'This bundle was just claimed by another driver';
  end if;

  perform 1 from public.vendor_suborders where delivery_bundle_id = p_bundle_id for update;

  if not exists (
    select 1 from public.vendor_suborders
    where delivery_bundle_id = p_bundle_id and status = 'ready'
  ) then
    raise exception 'No kitchen in this bundle is ready yet';
  end if;

  if exists (
    select 1 from public.vendor_suborders
    where delivery_bundle_id = p_bundle_id
      and status not in ('received', 'confirmed', 'preparing', 'ready', 'cancelled', 'refunded')
  ) then
    raise exception 'This bundle was just claimed by another driver';
  end if;

  select r.delivery_conflict_rule, r.delivery_payout_split_pct
    into v_conflict_rule, v_split_pct
  from public.regions r where r.id = v_bundle.region_id;

  -- Same kitchen-conflict rule as single claims; the driver's own stops in
  -- this bundle don't count against them.
  if v_conflict_rule = 'hard_block' then
    select count(*) into v_open_kitchen_orders
    from public.vendor_suborders
    where vendor_id = v_driver_vendor_id
      and status in ('received', 'confirmed', 'preparing')
      and delivery_bundle_id is distinct from p_bundle_id;
    if v_open_kitchen_orders > 0 then
      raise exception 'You have an open kitchen order in progress -- this region requires you to finish it before claiming a delivery';
    end if;
  end if;

  v_driver_payout_cents := round(v_bundle.delivery_fee_cents * v_split_pct / 100.0)::integer;

  insert into public.delivery_bundle_claims (
    delivery_bundle_id, driver_vendor_id, driver_team_member_id, driver_display_name,
    driver_payout_cents, cotto_delivery_fee_cents, delivery_payout_split_pct
  )
  values (
    p_bundle_id, v_driver_vendor_id, delivering_member_id, v_member_name,
    v_driver_payout_cents, v_bundle.delivery_fee_cents - v_driver_payout_cents, v_split_pct
  )
  returning * into v_claim;

  -- One per-stop claim row for every stop still in the run, ready or not.
  insert into public.delivery_claims (
    vendor_suborder_id, driver_vendor_id, driver_payout_cents, cotto_delivery_fee_cents,
    driver_team_member_id, driver_display_name, delivery_bundle_claim_id
  )
  select so.id, v_driver_vendor_id, 0, 0, delivering_member_id, v_member_name, v_claim.id
  from public.vendor_suborders so
  where so.delivery_bundle_id = p_bundle_id
    and so.status in ('received', 'confirmed', 'preparing', 'ready');

  update public.vendor_suborders
  set status = 'claimed'
  where delivery_bundle_id = p_bundle_id
    and status = 'ready';

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, metadata)
  values (
    auth.uid(), 'delivery_bundle_claimed', 'delivery_bundles', p_bundle_id,
    jsonb_build_object(
      'driver_vendor_id', v_driver_vendor_id,
      'driver_payout_cents', v_driver_payout_cents,
      'bundle_claim_id', v_claim.id,
      'driver_team_member_id', delivering_member_id,
      'driver_display_name', v_member_name
    )
  );

  -- Same as claim_delivery: a claim cancels any open pickup-or-refund offer,
  -- per stop.
  for v_stop in
    select so.id from public.vendor_suborders so
    where so.delivery_bundle_id = p_bundle_id
      and exists (
        select 1 from public.delivery_dispatch_events e
        where e.vendor_suborder_id = so.id
          and e.event_type = 't2_customer_offer_sent'
          and (e.payload->>'delivery_cycle')::integer = v_bundle.delivery_cycle
      )
      and not exists (
        select 1 from public.delivery_dispatch_events e
        where e.vendor_suborder_id = so.id
          and e.event_type in ('customer_chose_pickup', 'customer_chose_refund', 't3_auto_refunded')
          and (e.payload->>'delivery_cycle')::integer = v_bundle.delivery_cycle
      )
  loop
    insert into public.delivery_dispatch_events (vendor_suborder_id, event_type, payload)
    values (
      v_stop.id, 'claim_cancelled_pending_offer',
      jsonb_build_object('delivery_cycle', v_bundle.delivery_cycle, 'bundle_claim_id', v_claim.id, 'delivery_bundle_id', p_bundle_id)
    );
  end loop;

  return v_claim;
end;
$$;

-- ---------------------------------------------------------------------------
-- release_delivery_bundle_claim: driver gives the bundle back, or the stuck
-- watchdog releases it (service role). Only before any stop is picked up.
-- ---------------------------------------------------------------------------

create or replace function public.release_delivery_bundle_claim(p_bundle_id uuid, reason text)
returns public.delivery_bundle_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim public.delivery_bundle_claims;
begin
  select bc.* into v_claim
  from public.delivery_bundle_claims bc
  where bc.delivery_bundle_id = p_bundle_id and bc.released_at is null
  for update;

  if v_claim.id is null then
    raise exception 'No active claim on this bundle';
  end if;

  if auth.role() <> 'service_role' then
    if not exists (
      select 1 from public.vendors v
      where v.id = v_claim.driver_vendor_id and v.owner_profile_id = auth.uid()
    ) then
      raise exception 'You do not have an active claim on this bundle';
    end if;
  end if;

  perform 1 from public.vendor_suborders where delivery_bundle_id = p_bundle_id for update;

  if exists (
    select 1 from public.vendor_suborders
    where delivery_bundle_id = p_bundle_id
      and status in ('picked_up', 'en_route_to_customer', 'delivered', 'completed')
  ) then
    raise exception 'This bundle can no longer be released -- a stop has already been picked up';
  end if;

  update public.delivery_bundle_claims
  set released_at = now(), release_reason = reason
  where id = v_claim.id
  returning * into v_claim;

  update public.delivery_claims
  set released_at = now(), release_reason = reason
  where delivery_bundle_claim_id = v_claim.id and released_at is null;

  -- Claimed stops go back to ready with a fresh ready_at; every stop still in
  -- the run moves to the next cycle, matching the bundle.
  update public.vendor_suborders
  set status = case when status in ('claimed', 'en_route_to_pickup') then 'ready'::public.suborder_status else status end,
      ready_at = case when status in ('claimed', 'en_route_to_pickup') then now() else ready_at end,
      delivery_cycle = delivery_cycle + 1
  where delivery_bundle_id = p_bundle_id
    and status not in ('cancelled', 'refunded');

  update public.delivery_bundles
  set delivery_cycle = delivery_cycle + 1,
      pool_clock_started_at = case
        when exists (
          select 1 from public.vendor_suborders so
          where so.delivery_bundle_id = p_bundle_id and so.status = 'ready'
        ) then greatest(now(), delivery_window_at)
        else null
      end
  where id = p_bundle_id;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, reason, metadata)
  values (
    case when auth.role() = 'service_role' then null else auth.uid() end,
    case when auth.role() = 'service_role' then 'delivery_bundle_claim_auto_released' else 'delivery_bundle_claim_released' end,
    'delivery_bundles', p_bundle_id, reason,
    jsonb_build_object('driver_vendor_id', v_claim.driver_vendor_id, 'bundle_claim_id', v_claim.id)
  );

  return v_claim;
end;
$$;

-- ---------------------------------------------------------------------------
-- set_delivery_bundle_driver: change who is delivering (owner or an approved
-- team member) until the first pickup.
-- ---------------------------------------------------------------------------

create or replace function public.set_delivery_bundle_driver(p_bundle_id uuid, delivering_member_id uuid default null)
returns public.delivery_bundle_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim public.delivery_bundle_claims;
  v_member_name text;
begin
  select bc.* into v_claim
  from public.delivery_bundle_claims bc
  join public.vendors v on v.id = bc.driver_vendor_id
  where bc.delivery_bundle_id = p_bundle_id
    and bc.released_at is null
    and v.owner_profile_id = auth.uid()
  for update of bc;

  if v_claim.id is null then
    raise exception 'You don''t have an active claim on this bundle';
  end if;

  if exists (
    select 1 from public.vendor_suborders
    where delivery_bundle_id = p_bundle_id
      and status in ('picked_up', 'en_route_to_customer', 'delivered', 'completed')
  ) then
    raise exception 'The driver can only be changed before the first pickup';
  end if;

  if delivering_member_id is not null then
    v_member_name := public.approved_team_driver_name(v_claim.driver_vendor_id, delivering_member_id);
    if v_member_name is null then
      raise exception 'That team member isn''t approved to deliver for your storefront';
    end if;
  end if;

  update public.delivery_bundle_claims
  set driver_team_member_id = delivering_member_id,
      driver_display_name = v_member_name
  where id = v_claim.id
  returning * into v_claim;

  update public.delivery_claims
  set driver_team_member_id = delivering_member_id,
      driver_display_name = v_member_name
  where delivery_bundle_claim_id = v_claim.id and released_at is null;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, metadata)
  values (
    auth.uid(), 'delivery_bundle_driver_changed', 'delivery_bundles', p_bundle_id,
    jsonb_build_object('bundle_claim_id', v_claim.id, 'driver_team_member_id', delivering_member_id, 'driver_display_name', v_member_name)
  );

  return v_claim;
end;
$$;

-- ---------------------------------------------------------------------------
-- pool_delivery_bundles: what the driver pool shows for bundles, without the
-- customer's address. Kitchen and drop-off coordinates are rounded (~100 m),
-- like pool_pickup_coords (0067). The payout estimate uses the region's
-- current split; the real one is locked at claim.
-- ---------------------------------------------------------------------------

create or replace function public.pool_delivery_bundles()
returns table (
  delivery_bundle_id uuid,
  delivery_window_at timestamptz,
  pool_clock_started_at timestamptz,
  delivery_cycle integer,
  stop_count integer,
  ready_stop_count integer,
  route_miles numeric,
  delivery_fee_cents integer,
  driver_payout_estimate_cents integer,
  dropoff_lat double precision,
  dropoff_lng double precision,
  stops jsonb
)
language sql security definer set search_path = public stable
as $$
  select
    b.id,
    b.delivery_window_at,
    b.pool_clock_started_at,
    b.delivery_cycle,
    (select count(*)::integer from public.vendor_suborders so
      where so.delivery_bundle_id = b.id and so.status not in ('cancelled', 'refunded')),
    (select count(*)::integer from public.vendor_suborders so
      where so.delivery_bundle_id = b.id and so.status = 'ready'),
    b.route_miles,
    b.delivery_fee_cents,
    round(b.delivery_fee_cents * r.delivery_payout_split_pct / 100.0)::integer,
    round(b.delivery_lat::numeric, 3)::double precision,
    round(b.delivery_lng::numeric, 3)::double precision,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'suborder_id', so.id,
        'vendor_id', v.id,
        'storefront_name', v.storefront_name,
        'status', so.status,
        'stop_index', so.bundle_stop_index,
        'lat', round(v.lat::numeric, 3),
        'lng', round(v.lng::numeric, 3)
      ) order by so.bundle_stop_index), '[]'::jsonb)
      from public.vendor_suborders so
      join public.vendors v on v.id = so.vendor_id
      where so.delivery_bundle_id = b.id and so.status not in ('cancelled', 'refunded')
    )
  from public.delivery_bundles b
  join public.regions r on r.id = b.region_id
  where public.can_view_pool_bundle(b.id)
  order by b.delivery_window_at, b.id;
$$;

revoke execute on function public.validate_bundle_stop() from anon, public, authenticated;
revoke execute on function public.sync_bundle_stop_status() from anon, public, authenticated;
revoke execute on function public.claim_delivery_bundle(uuid, uuid) from anon, public;
revoke execute on function public.release_delivery_bundle_claim(uuid, text) from anon, public;
revoke execute on function public.set_delivery_bundle_driver(uuid, uuid) from anon, public;
revoke execute on function public.pool_delivery_bundles() from anon, public;
grant execute on function public.claim_delivery_bundle(uuid, uuid) to authenticated;
grant execute on function public.release_delivery_bundle_claim(uuid, text) to authenticated, service_role;
grant execute on function public.set_delivery_bundle_driver(uuid, uuid) to authenticated;
grant execute on function public.pool_delivery_bundles() to authenticated;
