-- 0079: retail delivery fee on deliveries + remittance report
-- (HANDOFF.md §54 B, step 4).
--
-- Some states put a flat fee on retail deliveries (Colorado, Minnesota).
-- The settings are on `states` (0077). Cotto adds the fee to its own
-- delivery charge (the platform delivery PaymentIntent), so:
--   * a single delivery stores it on vendor_suborders,
--   * a bundled delivery stores it once on delivery_bundles (one delivery),
--   * delivery_fee_cents stays the delivery fee alone: driver payouts and
--     bundle re-pricing never include the RDF.
--
-- The fee is switched on per state by setting states.rdf_effective_from;
-- null means off, so the seeded Colorado and Minnesota rows charge nothing
-- until the admin confirms the amount and sets a date.
--
-- collected_at is set when the delivery charge is captured; refunded_cents
-- when the whole delivery charge is refunded (no delivery happened). The
-- report counts collected minus refunded, by the delivery address's state
-- and the month it was collected in that state's time zone.

alter table public.vendor_suborders
  add column retail_delivery_fee_cents integer not null default 0
    check (retail_delivery_fee_cents >= 0),
  add column retail_delivery_fee_state text references public.states (code),
  add column retail_delivery_fee_collected_at timestamptz,
  add column retail_delivery_fee_refunded_cents integer not null default 0
    check (retail_delivery_fee_refunded_cents >= 0 and retail_delivery_fee_refunded_cents <= retail_delivery_fee_cents),
  add constraint vendor_suborders_rdf_state_check
    check (retail_delivery_fee_cents = 0 or retail_delivery_fee_state is not null);

alter table public.delivery_bundles
  add column retail_delivery_fee_cents integer not null default 0
    check (retail_delivery_fee_cents >= 0),
  add column retail_delivery_fee_state text references public.states (code),
  add column retail_delivery_fee_collected_at timestamptz,
  add column retail_delivery_fee_refunded_cents integer not null default 0
    check (retail_delivery_fee_refunded_cents >= 0 and retail_delivery_fee_refunded_cents <= retail_delivery_fee_cents),
  add constraint delivery_bundles_rdf_state_check
    check (retail_delivery_fee_cents = 0 or retail_delivery_fee_state is not null);

comment on column public.vendor_suborders.retail_delivery_fee_cents is
  'State retail delivery fee on this single delivery, part of Cotto''s delivery charge, not of delivery_fee_cents (§54 B step 4). 0 for bundled stops (the bundle holds it).';
comment on column public.delivery_bundles.retail_delivery_fee_cents is
  'State retail delivery fee for the bundle''s one delivery, part of the delivery charge, not of delivery_fee_cents (§54 B step 4).';

-- Server-only, like the other payment columns (0063). delivery_bundles is
-- already closed to authenticated writes (0072).
create or replace function public.guard_suborder_rdf_columns()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;
  if new.retail_delivery_fee_cents is distinct from old.retail_delivery_fee_cents
     or new.retail_delivery_fee_state is distinct from old.retail_delivery_fee_state
     or new.retail_delivery_fee_collected_at is distinct from old.retail_delivery_fee_collected_at
     or new.retail_delivery_fee_refunded_cents is distinct from old.retail_delivery_fee_refunded_cents then
    raise exception 'Retail delivery fee columns on vendor_suborders can only be set by the server';
  end if;
  return new;
end;
$$;

create trigger guard_suborder_rdf_columns before update on public.vendor_suborders
  for each row execute function public.guard_suborder_rdf_columns();

create index vendor_suborders_rdf_collected_idx on public.vendor_suborders (retail_delivery_fee_collected_at)
  where retail_delivery_fee_collected_at is not null;
create index delivery_bundles_rdf_collected_idx on public.delivery_bundles (retail_delivery_fee_collected_at)
  where retail_delivery_fee_collected_at is not null;

-- Remittance report for the admin: one row per state and month.
create or replace function public.admin_retail_delivery_fee_report(p_from date, p_to date)
returns table (
  state text,
  state_name text,
  month date,
  deliveries bigint,
  collected_cents bigint,
  refunded_cents bigint,
  net_cents bigint
)
language plpgsql stable security definer set search_path = public
as $$
begin
  -- The admin app calls this with its server-side service-role client.
  if auth.role() <> 'service_role' and not public.is_ops_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  return query
  with fees as (
    select so.retail_delivery_fee_state as code, so.retail_delivery_fee_collected_at as at,
           so.retail_delivery_fee_cents as cents, so.retail_delivery_fee_refunded_cents as refunded
      from public.vendor_suborders so
     where so.retail_delivery_fee_collected_at is not null
    union all
    select b.retail_delivery_fee_state, b.retail_delivery_fee_collected_at,
           b.retail_delivery_fee_cents, b.retail_delivery_fee_refunded_cents
      from public.delivery_bundles b
     where b.retail_delivery_fee_collected_at is not null
  ),
  local as (
    select f.code, s.name, date_trunc('month', f.at at time zone s.time_zone)::date as m, f.cents, f.refunded
      from fees f
      join public.states s on s.code = f.code
  )
  select l.code, l.name, l.m, count(*), sum(l.cents)::bigint, sum(l.refunded)::bigint, sum(l.cents - l.refunded)::bigint
    from local l
   where l.m >= date_trunc('month', p_from)::date
     and l.m <= date_trunc('month', p_to)::date
   group by l.code, l.name, l.m
   order by l.m desc, l.code;
end;
$$;

revoke all on function public.admin_retail_delivery_fee_report(date, date) from public, anon;
grant execute on function public.admin_retail_delivery_fee_report(date, date) to authenticated, service_role;
