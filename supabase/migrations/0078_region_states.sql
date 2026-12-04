-- 0078: regions belong to a state and a time zone; kitchens in a state that
-- isn't open are waitlisted (HANDOFF.md §54 B, step 1). Builds on 0075.
--
-- Rules:
--   * regions.state (references states) and regions.time_zone (defaults to
--     the state's). Existing regions are backfilled: North Shore Chicago =
--     IL / America/Chicago; any other region from its vendors' state, or
--     the test project's "Florida Panhandle" (ZIP 32304, Tallahassee) = FL.
--   * A vendor is placed in a region only if the region is active, lists
--     the kitchen ZIP, is in the kitchen's state, and that state is open.
--     Otherwise the vendor stays a regionless draft, or is waitlisted on
--     submit, exactly as for an unserved ZIP in 0075 (founder, answer 4).
--     An approved vendor can't move their kitchen somewhere unserved.
--   * Opening a state releases its waitlisted vendors whose ZIP is in one
--     of its active regions (to pending_review). Closing a state is refused
--     while it has vendors past draft/waitlisted.
--   * A ZIP can't move to a region in another state while it has vendors
--     past draft, and a region's state can't change while it has them.
--
-- Nothing here changes for Illinois vendors today (IL is open and NSC is IL).

-- 1. Columns + backfill ------------------------------------------------------

alter table public.regions
  add column state text references public.states (code),
  add column time_zone text;

update public.regions set state = 'IL' where slug = 'north-shore-chicago';

-- Other regions: the state most of their vendors are in.
update public.regions r
set state = s.st
from (
  select distinct on (v.region_id) v.region_id, upper(btrim(v.state)) as st
  from public.vendors v
  join public.states st on st.code = upper(btrim(v.state))
  where v.region_id is not null and v.deleted_at is null
  group by v.region_id, upper(btrim(v.state))
  order by v.region_id, count(*) desc
) s
where r.id = s.region_id and r.state is null;

-- Test project's Florida region from the §50 admin checks (no vendors).
update public.regions set state = 'FL' where slug = 'florida-panhandle' and state is null;

do $$
declare
  v_name text;
begin
  select name into v_name from public.regions where state is null limit 1;
  if v_name is not null then
    raise exception 'Region "%" has no state; set regions.state before applying 0078', v_name;
  end if;
end;
$$;

update public.regions r
  set time_zone = s.time_zone
  from public.states s
  where s.code = r.state and r.time_zone is null;

-- The backfill queued 0075's deferred apply_region_zip_changes events (no-ops:
-- ZIPs and is_active are unchanged); run them now, since ALTER TABLE refuses
-- a table with pending trigger events.
set constraints all immediate;

alter table public.regions alter column state set not null;
alter table public.regions alter column time_zone set not null;

comment on column public.regions.state is
  'Two-letter state code (states.code). Vendors are placed here only if their kitchen is in this state and the state is open (0078).';
comment on column public.regions.time_zone is
  'IANA time zone for this region''s pickup slots, hours and timers (used from step 3 of HANDOFF §54 B). Defaults to the state''s.';

-- 2. Region defaults + guards --------------------------------------------------

create or replace function public.region_state_rules()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_count int;
begin
  new.state := upper(btrim(new.state));

  if new.time_zone is null or btrim(new.time_zone) = '' then
    select time_zone into new.time_zone from public.states where code = new.state;
  end if;
  if not public.is_valid_time_zone(new.time_zone) then
    raise exception '"%" is not a known time zone (use a name like America/Chicago)', new.time_zone
      using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' and new.state is distinct from old.state then
    select count(*) into v_count
      from public.vendors
      where region_id = new.id and status not in ('draft', 'waitlisted') and deleted_at is null;
    if v_count > 0 then
      raise exception 'Region "%" has % vendor(s); its state can''t change.', old.name, v_count
        using errcode = '23503';
    end if;
  end if;

  return new;
end;
$$;

create trigger region_state_rules
  before insert or update of state, time_zone on public.regions
  for each row execute function public.region_state_rules();

-- 3. Placement -------------------------------------------------------------------

-- The region a kitchen at this ZIP and state would be placed in, or null.
create or replace function public.placement_region(p_zip text, p_state text)
returns uuid
language sql stable security definer set search_path = public
as $$
  select r.id
  from public.regions r
  join public.states s on s.code = r.state
  where r.is_active
    and s.is_open
    and btrim(p_zip) = any (r.zip_codes)
    and r.state = upper(btrim(p_state))
  limit 1;
$$;

create or replace function public.set_vendor_region()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_region uuid;
  v_state public.states;
begin
  if new.zip is null or btrim(new.zip) = '' then
    return new;
  end if;

  -- Only placement moments: a new row, a ZIP or state change, or the
  -- self-submit (draft -> pending_review). Publish toggles etc. leave the
  -- region alone.
  if tg_op = 'UPDATE'
     and btrim(new.zip) is not distinct from btrim(old.zip)
     and upper(btrim(new.state)) is not distinct from upper(btrim(old.state))
     and not (old.status = 'draft' and new.status = 'pending_review') then
    return new;
  end if;

  v_region := public.placement_region(new.zip, new.state);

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
    select * into v_state from public.states where code = upper(btrim(new.state));
    if v_state.code is not null and not v_state.is_open then
      raise exception 'Cotto isn''t open to kitchens in % yet.', v_state.name using errcode = 'P0001';
    end if;
    raise exception 'ZIP % is not in a Cotto delivery region yet.', btrim(new.zip) using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger set_vendor_region on public.vendors;
create trigger set_vendor_region
  before insert or update of zip, state, status on public.vendors
  for each row execute function public.set_vendor_region();

-- 4. Region ZIP changes respect states (replaces 0075's version) ---------------

create or replace function public.apply_region_zip_changes()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_now public.regions;
  v_old_zips text[] := case when tg_op = 'UPDATE' then old.zip_codes else '{}'::text[] end;
  v_was_active boolean := case when tg_op = 'UPDATE' then old.is_active else false end;
  v_zip text;
  v_target public.regions;
  v_stranded int;
  v_wrong_state int;
  v_release text[];
begin
  if tg_op = 'UPDATE' and old.zip_codes = new.zip_codes and old.is_active = new.is_active then
    return null;
  end if;

  -- Deferred: judge against the state at commit, not this event's NEW row.
  select * into v_now from public.regions where id = new.id;
  if not found then
    return null;
  end if;

  -- ZIPs this event took away from the region.
  foreach v_zip in array v_old_zips loop
    continue when v_zip = any (new.zip_codes) or v_zip = any (v_now.zip_codes);

    select * into v_target from public.regions where v_zip = any (zip_codes) limit 1;

    if v_target.id is not null then
      -- Moved: vendors go with it, but only within one state.
      select count(*) into v_wrong_state
        from public.vendors
        where region_id = new.id and btrim(zip) = v_zip
          and status <> 'draft' and deleted_at is null
          and upper(btrim(state)) is distinct from v_target.state;
      if v_wrong_state > 0 then
        raise exception 'ZIP % has % vendor(s) in another state than region "%" (%).',
          v_zip, v_wrong_state, v_target.name, v_target.state
          using errcode = '23503';
      end if;
      update public.vendors
        set region_id = v_target.id
        where region_id = new.id and btrim(zip) = v_zip and status <> 'draft';
      update public.vendors
        set region_id = public.placement_region(zip, state)
        where region_id = new.id and btrim(zip) = v_zip and status = 'draft';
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

  -- ZIPs newly served: release waitlisted vendors (and unplaced drafts) in
  -- this region's state, if that state is open.
  if v_now.is_active and exists (select 1 from public.states where code = v_now.state and is_open) then
    v_release := case
      when not v_was_active then v_now.zip_codes
      else array(select z from unnest(v_now.zip_codes) as z where z <> all (v_old_zips))
    end;
    if cardinality(v_release) > 0 then
      update public.vendors
        set region_id = v_now.id,
            status = case when status = 'waitlisted' then 'pending_review'::public.vendor_status else status end
        where btrim(zip) = any (v_release)
          and upper(btrim(state)) = v_now.state
          and deleted_at is null
          and (status = 'waitlisted' or (status = 'draft' and region_id is null));
    end if;
  end if;

  return null;
end;
$$;

-- 5. Opening / closing a state ----------------------------------------------------

create or replace function public.apply_state_open_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_count int;
begin
  if new.is_open = old.is_open then
    return null;
  end if;

  if new.is_open then
    -- Release waitlisted vendors (and place unplaced drafts) whose ZIP is in
    -- an active region of this state.
    update public.vendors v
      set region_id = r.id,
          status = case when v.status = 'waitlisted' then 'pending_review'::public.vendor_status else v.status end
      from public.regions r
      where r.state = new.code
        and r.is_active
        and btrim(v.zip) = any (r.zip_codes)
        and upper(btrim(v.state)) = new.code
        and v.deleted_at is null
        and (v.status = 'waitlisted' or (v.status = 'draft' and v.region_id is null));
  else
    select count(*) into v_count
      from public.vendors v
      join public.regions r on r.id = v.region_id
      where r.state = new.code and v.status not in ('draft', 'waitlisted') and v.deleted_at is null;
    if v_count > 0 then
      raise exception '% has % vendor(s) placed in its regions; it can''t be closed.', new.name, v_count
        using errcode = '23503';
    end if;
    update public.vendors v
      set region_id = null
      from public.regions r
      where r.id = v.region_id and r.state = new.code and v.status = 'draft';
  end if;

  return null;
end;
$$;

create trigger apply_state_open_change
  after update of is_open on public.states
  for each row execute function public.apply_state_open_change();

-- Sanity: every placed vendor's kitchen state matches its region's state.
do $$
declare
  v_name text;
begin
  select v.storefront_name into v_name
    from public.vendors v
    join public.regions r on r.id = v.region_id
    where v.deleted_at is null and v.status not in ('draft', 'waitlisted')
      and upper(btrim(v.state)) is distinct from r.state
    limit 1;
  if v_name is not null then
    raise exception 'Vendor "%" is in a region of another state; fix before applying 0078', v_name;
  end if;
end;
$$;
