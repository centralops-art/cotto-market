-- 0075: region framework, database rules (HANDOFF.md §50, step 1).
--
-- Founder's rules (2026-12-02):
--   * A vendor's region comes from their kitchen ZIP, set automatically.
--   * A kitchen ZIP in no active region: the vendor is waitlisted on submit
--     (status 'waitlisted', no region) until an admin adds the ZIP to a
--     region, which moves them to pending_review.
--   * Each ZIP belongs to at most one region (active or not).
--   * Moving a ZIP to another region moves every vendor in that ZIP with it.
--   * Removing a ZIP that still has non-draft vendors (and isn't moved to
--     another region) is refused; admin moves it instead.
--
-- Pieces:
--   1. Backfill: each vendor ZIP that no region lists is added to that
--      vendor's current region (founder's call: on the test project this
--      adds 60014 and 60025 to North Shore Chicago), so nobody moves.
--   2. vendors.region_id becomes nullable, but only draft/waitlisted
--      vendors may be without a region (CHECK).
--   3. regions BEFORE trigger: cleans the ZIP list (trim, de-dupe, sort,
--      5 digits) and refuses a ZIP another region already has.
--   4. regions deferred constraint trigger (runs at commit): moves vendors
--      of moved ZIPs, refuses removals that would strand vendors, and
--      releases waitlisted vendors when their ZIP joins an active region.
--      Deferred so a move (remove from A, add to B) can happen in one
--      transaction in either order.
--   5. vendors BEFORE trigger set_vendor_region: sets region_id from the
--      kitchen ZIP on insert, ZIP change and self-submit. Named to fire
--      after guard_vendor_owner_update (alphabetical), so the guard's
--      "owners can't change region_id" check sees the owner's own payload.
--   6. admin_set_region_zip_codes(): service-role RPC that sets a region's
--      ZIPs, taking any of them away from other regions in the same
--      transaction (a move). The admin app confirms moves before calling.
--
-- Old app builds keep working: they insert new vendors with the first
-- active region (now corrected from the ZIP once the address is saved),
-- and show a waitlisted vendor the generic "Build Your Storefront" button.

-- 1. Backfill -----------------------------------------------------------------

update public.regions r
set zip_codes = r.zip_codes || missing.zips
from (
  select v.region_id, array_agg(distinct btrim(v.zip)) as zips
  from public.vendors v
  where v.deleted_at is null
    and v.region_id is not null
    and btrim(v.zip) ~ '^\d{5}$'
    and not exists (select 1 from public.regions r2 where btrim(v.zip) = any (r2.zip_codes))
  group by v.region_id
) missing
where r.id = missing.region_id;

-- 2. Region optional only before approval --------------------------------------

alter table public.vendors alter column region_id drop not null;

alter table public.vendors
  add constraint vendors_region_required
  check (region_id is not null or status in ('draft', 'waitlisted'));

comment on column public.vendors.region_id is
  'Set from the kitchen ZIP by set_vendor_region (0075). Null only for draft vendors whose ZIP no active region covers, and waitlisted vendors.';

-- Region lookup used for placement: only active regions take new vendors.
create or replace function public.active_region_for_zip(p_zip text)
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from public.regions where is_active and btrim(p_zip) = any (zip_codes) limit 1;
$$;

-- 3. ZIP list hygiene + one region per ZIP --------------------------------------

create or replace function public.normalize_region_zip_codes()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_zips text[];
  v_bad text;
  v_dupe text;
  v_other text;
begin
  select coalesce(array_agg(distinct btrim(z) order by btrim(z)), '{}')
    into v_zips
    from unnest(coalesce(new.zip_codes, '{}')) as z
    where btrim(z) <> '';

  select z into v_bad from unnest(v_zips) as z where z !~ '^\d{5}$' limit 1;
  if v_bad is not null then
    raise exception '"%" is not a 5-digit ZIP code', v_bad using errcode = '22023';
  end if;

  -- Serialize ZIP edits so two regions can't claim the same ZIP at once.
  perform pg_advisory_xact_lock(hashtext('public.regions.zip_codes'));

  select z, r.name into v_dupe, v_other
    from public.regions r, unnest(v_zips) as z
    where r.id <> new.id and z = any (r.zip_codes)
    limit 1;
  if v_dupe is not null then
    raise exception 'ZIP % already belongs to region "%". Move it from there instead.', v_dupe, v_other
      using errcode = '23505';
  end if;

  new.zip_codes := v_zips;
  return new;
end;
$$;

create trigger normalize_region_zip_codes
  before insert or update of zip_codes on public.regions
  for each row execute function public.normalize_region_zip_codes();

-- 4. Vendors follow their ZIP (runs at commit) ----------------------------------

create or replace function public.apply_region_zip_changes()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_now public.regions;
  v_old_zips text[] := case when tg_op = 'UPDATE' then old.zip_codes else '{}'::text[] end;
  v_was_active boolean := case when tg_op = 'UPDATE' then old.is_active else false end;
  v_zip text;
  v_target uuid;
  v_stranded int;
  v_release text[];
begin
  if tg_op = 'UPDATE' and old.zip_codes = new.zip_codes and old.is_active = new.is_active then
    return null;
  end if;

  -- Deferred: judge against the state at commit, not this event's NEW row,
  -- since later statements in the transaction may have changed it again.
  select * into v_now from public.regions where id = new.id;
  if not found then
    return null;
  end if;

  -- ZIPs this event took away from the region.
  foreach v_zip in array v_old_zips loop
    continue when v_zip = any (new.zip_codes) or v_zip = any (v_now.zip_codes);

    select id into v_target from public.regions where v_zip = any (zip_codes) limit 1;

    if v_target is not null then
      -- Moved: every vendor in this ZIP goes with it.
      update public.vendors
        set region_id = v_target
        where region_id = new.id and btrim(zip) = v_zip;
    else
      select count(*) into v_stranded
        from public.vendors
        where region_id = new.id and btrim(zip) = v_zip
          and status <> 'draft' and deleted_at is null;
      if v_stranded > 0 then
        raise exception 'ZIP % has % vendor(s) in region "%". Move the ZIP to another region instead of removing it.',
          v_zip, v_stranded, v_now.name
          using errcode = '23503';
      end if;
      update public.vendors
        set region_id = null
        where region_id = new.id and btrim(zip) = v_zip and status = 'draft' and deleted_at is null;
    end if;
  end loop;

  -- ZIPs newly served: release waitlisted vendors (and unplaced drafts).
  if v_now.is_active then
    v_release := case
      when not v_was_active then v_now.zip_codes
      else array(select z from unnest(v_now.zip_codes) as z where z <> all (v_old_zips))
    end;
    if cardinality(v_release) > 0 then
      update public.vendors
        set region_id = v_now.id,
            status = case when status = 'waitlisted' then 'pending_review'::public.vendor_status else status end
        where btrim(zip) = any (v_release)
          and deleted_at is null
          and (status = 'waitlisted' or (status = 'draft' and region_id is null));
    end if;
  end if;

  return null;
end;
$$;

create constraint trigger apply_region_zip_changes
  after insert or update on public.regions
  deferrable initially deferred
  for each row execute function public.apply_region_zip_changes();

-- 5. Vendor placement by kitchen ZIP --------------------------------------------

create or replace function public.set_vendor_region()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_region uuid;
begin
  if new.zip is null or btrim(new.zip) = '' then
    return new;
  end if;

  -- Only placement moments: a new row, a ZIP change, or the self-submit
  -- (draft -> pending_review). Publish toggles etc. leave the region alone.
  if tg_op = 'UPDATE'
     and btrim(new.zip) is not distinct from btrim(old.zip)
     and not (old.status = 'draft' and new.status = 'pending_review') then
    return new;
  end if;

  v_region := public.active_region_for_zip(new.zip);

  if v_region is not null then
    new.region_id := v_region;
    if new.status = 'waitlisted' then
      new.status := 'pending_review';
    end if;
  elsif new.status = 'draft' or new.status = 'waitlisted' then
    new.region_id := null;
  elsif tg_op = 'UPDATE' and old.status = 'draft' and new.status = 'pending_review' then
    new.region_id := null;
    new.status := 'waitlisted';
  else
    raise exception 'ZIP % is not in a Cotto delivery region yet.', btrim(new.zip) using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger set_vendor_region
  before insert or update of zip, status on public.vendors
  for each row execute function public.set_vendor_region();

-- 6. Admin RPC: set a region's ZIPs, moving any from other regions --------------

create or replace function public.admin_set_region_zip_codes(p_region_id uuid, p_zip_codes text[])
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_zips text[];
begin
  if not (auth.role() = 'service_role' or public.is_ops_admin()) then
    raise exception 'Only an ops admin can change region ZIP codes' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct btrim(z)), '{}')
    into v_zips
    from unnest(coalesce(p_zip_codes, '{}')) as z
    where btrim(z) <> '';

  -- A move: take the requested ZIPs away from any other region first.
  update public.regions
    set zip_codes = array(select z from unnest(zip_codes) as z where z <> all (v_zips))
    where id <> p_region_id and zip_codes && v_zips;

  update public.regions set zip_codes = v_zips where id = p_region_id;
  if not found then
    raise exception 'Region not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.admin_set_region_zip_codes(uuid, text[]) from public, anon, authenticated;
grant execute on function public.admin_set_region_zip_codes(uuid, text[]) to service_role;

-- Sanity check after the backfill: no ZIP may sit in two regions already.
do $$
declare
  v_zip text;
begin
  select z into v_zip
    from public.regions r, unnest(r.zip_codes) as z
    group by z having count(*) > 1
    limit 1;
  if v_zip is not null then
    raise exception 'ZIP % is listed in more than one region; fix before applying 0075', v_zip;
  end if;
end;
$$;
