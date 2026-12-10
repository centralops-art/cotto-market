-- 0093: admin permission levels, region/ZIP scoping, and claims (HANDOFF.md §66).
--
-- Founder, 2026-12-09. Levels, highest first:
--   global         everything (Global Admin)
--   regional_edit  their regions; can edit Region Settings and add local admins
--   regional_view  their regions; Region Settings are view only
--   local_view     their ZIP codes; Region Settings are view only
-- The two founder accounts are global and can't be changed or switched off.
--
-- Pieces:
--   1. admin_users: who is an admin, at what level, over which regions or
--      ZIPs. Replaces system_settings.admin_allow_list as the sign-in gate.
--      (That list stays: edge functions email Central Ops alerts to it.)
--   2. is_ops_admin() now means "a global admin who passed MFA in this
--      session". It guards direct database access (RLS, storage, guard
--      triggers) for signed-in users, where the admin site's region and ZIP
--      filtering does not apply, so scoped admins must never pass it. It used
--      to check profiles.role alone, with no MFA.
--   3. admin_scoped_*(): the one place scoping is decided. The admin site
--      reads lists and checks access through these.
--   4. admin_work_items: one row per flagged review or application an admin
--      claims; on resolve it becomes the record of who decided what.
--   5. admin_claim_item / admin_release_item / admin_resolve_*: claim and
--      decide in one transaction, so two admins can't both act on an item.
--
-- Scope is by kitchen: an order, review or application belongs to the region
-- and ZIP its kitchen is in now. All functions here are service role only.
--
-- Rollback: restore 0010's is_ops_admin() body and redeploy the previous admin
-- site (it reads admin_allow_list and profiles.role).

-- 1. Admin accounts ------------------------------------------------------------

create type public.admin_level as enum ('global', 'regional_edit', 'regional_view', 'local_view');

create table public.admin_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and email like '%_@_%'),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 80),
  level public.admin_level not null,
  region_ids uuid[] not null default '{}',
  zip_codes text[] not null default '{}',
  is_founder boolean not null default false,
  is_active boolean not null default true,
  -- Linked at the first admin sign-in (the emailed code proves the address).
  profile_id uuid unique references public.profiles (id) on delete set null,
  created_by uuid references public.admin_users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_users_scope_matches_level check (
    case level
      when 'global' then cardinality(region_ids) = 0 and cardinality(zip_codes) = 0
      when 'local_view' then cardinality(region_ids) = 0 and cardinality(zip_codes) > 0
      else cardinality(region_ids) > 0 and cardinality(zip_codes) = 0
    end
  ),
  constraint admin_users_founder_is_global check (not is_founder or (level = 'global' and is_active))
);

create trigger set_updated_at before update on public.admin_users
  for each row execute function public.set_updated_at();

alter table public.admin_users enable row level security;
revoke all on public.admin_users from public, anon, authenticated;
grant select, insert, update, delete on public.admin_users to service_role;

-- A founder account can't be demoted, switched off, moved to another email or
-- deleted, so nobody can lock the founder out.
create or replace function public.guard_founder_admin()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_founder then
      raise exception 'A founder account can''t be removed' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.is_founder is distinct from old.is_founder
     or (old.is_founder and (new.level <> old.level or new.email <> old.email or new.is_active <> old.is_active)) then
    raise exception 'A founder account can''t be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_founder_admin before update or delete on public.admin_users
  for each row execute function public.guard_founder_admin();

-- profiles.role keeps meaning "global admin" for the code that still reads it
-- (the app's Sentry test buttons). Scoped admins keep their ordinary role.
create or replace function public.sync_admin_profile_role()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op <> 'INSERT' and old.profile_id is not null
     and (tg_op = 'DELETE' or new.profile_id is distinct from old.profile_id) then
    update public.profiles set role = 'customer'
      where id = old.profile_id and role in ('ops_admin', 'ops_owner');
  end if;
  if tg_op <> 'DELETE' and new.profile_id is not null then
    if new.level = 'global' and new.is_active then
      update public.profiles set role = 'ops_admin'
        where id = new.profile_id and role not in ('ops_admin', 'ops_owner');
    else
      update public.profiles set role = 'customer'
        where id = new.profile_id and role in ('ops_admin', 'ops_owner');
    end if;
  end if;
  return null;
end;
$$;

create trigger sync_admin_profile_role
  after insert or delete or update of profile_id, level, is_active on public.admin_users
  for each row execute function public.sync_admin_profile_role();

-- Today's admins. The founder's two accounts are global. Anyone else on the
-- old allow-list gets the founder's stated default, Regional Admin View, for
-- the regions that exist now (skipped if there are none, as on a fresh local
-- database, where seed.sql adds its own admin).
insert into public.admin_users (email, full_name, level, is_founder, profile_id)
select f.email, f.full_name, 'global', true,
       (select p.id from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = f.email limit 1)
from (values ('cpitts1183@gmail.com', 'Founder'), ('centralops@cottomarket.com', 'Central Ops')) as f (email, full_name);

insert into public.admin_users (email, full_name, level, region_ids, profile_id)
select a.email, coalesce(nullif(btrim(left(p.full_name, 80)), ''), split_part(a.email, '@', 1)), 'regional_view',
       (select array_agg(r.id order by r.name) from public.regions r), p.id
from (
  select distinct lower(btrim(e)) as email from public.system_settings s, unnest(s.admin_allow_list) as e
) a
left join lateral (
  select pr.id, pr.full_name from auth.users u join public.profiles pr on pr.id = u.id
  where lower(u.email) = a.email limit 1
) p on true
where a.email like '%_@_%'
  and exists (select 1 from public.regions)
on conflict (email) do nothing;

-- 2. Direct database access: global admins with MFA only -------------------------

create or replace function public.is_ops_admin()
returns boolean
language sql security definer set search_path = public stable
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (
      select 1 from public.admin_users
      where profile_id = auth.uid() and level = 'global' and is_active
    );
$$;

-- Leftover admin roles on accounts that aren't global admins.
update public.profiles p
set role = 'customer'
where p.role in ('ops_admin', 'ops_owner')
  and not exists (select 1 from public.admin_users a where a.profile_id = p.id and a.level = 'global' and a.is_active);

comment on column public.system_settings.admin_allow_list is
  'Who gets Central Ops alert emails from the edge functions. No longer decides who can sign in to the admin site: that is admin_users (0093).';

-- 3. Scoping ----------------------------------------------------------------------
-- p_admin_id: whose access applies. p_region_id: optionally narrow to one
-- region. An unknown or switched-off admin gets nothing.

create or replace function public.admin_sees_everything(p_admin_id uuid, p_region_id uuid)
returns boolean
language sql stable set search_path = public
as $$
  select p_region_id is null
    and exists (select 1 from public.admin_users where id = p_admin_id and is_active and level = 'global');
$$;

-- A regional admin also sees kitchens not placed yet (drafts, waitlisted)
-- whose ZIP is in one of their regions.
create or replace function public.admin_scoped_vendors(p_admin_id uuid, p_region_id uuid default null)
returns setof public.vendors
language sql stable set search_path = public
as $$
  select v.*
  from public.vendors v
  where exists (
      select 1 from public.admin_users a
      where a.id = p_admin_id and a.is_active
        and (
          a.level = 'global'
          or (a.level in ('regional_edit', 'regional_view') and (
            v.region_id = any (a.region_ids)
            or (v.region_id is null and exists (
              select 1 from public.regions r where r.id = any (a.region_ids) and btrim(v.zip) = any (r.zip_codes)
            ))
          ))
          or (a.level = 'local_view' and btrim(v.zip) = any (a.zip_codes))
        )
    )
    and (
      p_region_id is null
      or v.region_id = p_region_id
      or (v.region_id is null and exists (
        select 1 from public.regions r where r.id = p_region_id and btrim(v.zip) = any (r.zip_codes)
      ))
    );
$$;

-- A local admin sees the settings of each region one of their ZIPs is in.
create or replace function public.admin_scoped_regions(p_admin_id uuid, p_region_id uuid default null)
returns setof public.regions
language sql stable set search_path = public
as $$
  select r.*
  from public.regions r
  where (p_region_id is null or r.id = p_region_id)
    and exists (
      select 1 from public.admin_users a
      where a.id = p_admin_id and a.is_active
        and (
          a.level = 'global'
          or (a.level in ('regional_edit', 'regional_view') and r.id = any (a.region_ids))
          or (a.level = 'local_view' and r.zip_codes && a.zip_codes)
        )
    );
$$;

create or replace function public.admin_scoped_orders(p_admin_id uuid, p_region_id uuid default null)
returns setof public.orders
language sql stable set search_path = public
as $$
  select o.*
  from public.orders o
  where public.admin_sees_everything(p_admin_id, p_region_id)
    or o.id in (
      select so.order_id from public.vendor_suborders so
      where so.vendor_id in (select v.id from public.admin_scoped_vendors(p_admin_id, p_region_id) v)
    );
$$;

create or replace function public.admin_scoped_suborders(p_admin_id uuid, p_region_id uuid default null)
returns setof public.vendor_suborders
language sql stable set search_path = public
as $$
  select so.*
  from public.vendor_suborders so
  where so.vendor_id in (select v.id from public.admin_scoped_vendors(p_admin_id, p_region_id) v);
$$;

create or replace function public.admin_scoped_reviews(p_admin_id uuid, p_region_id uuid default null)
returns setof public.reviews
language sql stable set search_path = public
as $$
  select r.*
  from public.reviews r
  where r.vendor_id in (select v.id from public.admin_scoped_vendors(p_admin_id, p_region_id) v);
$$;

-- Customers of a region: anyone who placed an order with a kitchen there, and
-- the kitchens' owners. Other admins' accounts are never in a scoped admin's
-- list, so they can't suspend or reset one.
create or replace function public.admin_scoped_profiles(p_admin_id uuid, p_region_id uuid default null)
returns setof public.profiles
language sql stable set search_path = public
as $$
  select p.*
  from public.profiles p
  where public.admin_sees_everything(p_admin_id, p_region_id)
    or (
      (
        p.id in (
          select o.customer_profile_id from public.admin_scoped_orders(p_admin_id, p_region_id) o
          where o.status <> 'pending_payment'
        )
        or p.id in (select v.owner_profile_id from public.admin_scoped_vendors(p_admin_id, p_region_id) v)
      )
      and (
        public.admin_sees_everything(p_admin_id, null)
        or not exists (select 1 from public.admin_users a where a.profile_id = p.id and a.is_active)
      )
    );
$$;

-- A refund covers the whole order, so every kitchen on it has to be in scope
-- (only old multi-kitchen orders have more than one).
create or replace function public.admin_order_fully_in_scope(p_admin_id uuid, p_order_id uuid)
returns boolean
language sql stable set search_path = public
as $$
  select public.admin_sees_everything(p_admin_id, null)
    or (
      exists (select 1 from public.vendor_suborders so where so.order_id = p_order_id)
      and not exists (
        select 1 from public.vendor_suborders so
        where so.order_id = p_order_id
          and so.vendor_id not in (select v.id from public.admin_scoped_vendors(p_admin_id) v)
      )
    );
$$;

-- 4. Claims and resolutions ----------------------------------------------------------

create table public.admin_work_items (
  id uuid primary key default gen_random_uuid(),
  item_type text not null
    check (item_type in ('review', 'vendor_application', 'driver_application', 'family_driver_application')),
  -- reviews.id, vendors.id, vendor_delivery_profiles.id or vendor_team_drivers.id.
  -- Not a foreign key: a deleted review's record has to outlive it.
  item_id uuid not null,
  vendor_id uuid references public.vendors (id) on delete set null,
  claimed_by uuid references public.admin_users (id) on delete set null,
  claimed_at timestamptz not null default now(),
  resolved_by uuid references public.admin_users (id) on delete set null,
  resolved_at timestamptz,
  resolution text check (resolution in ('restored', 'kept', 'deleted', 'approved', 'rejected')),
  reason text,
  -- What was decided on, since the review itself may be gone. The customer is
  -- kept by id, not name, so account deletion still removes their name.
  snapshot jsonb not null default '{}'::jsonb,
  constraint admin_work_items_resolved_together check ((resolved_at is null) = (resolution is null))
);

-- One open claim per item. Resubmitted applications get a new row each round.
create unique index admin_work_items_one_open on public.admin_work_items (item_type, item_id) where resolved_at is null;
create index admin_work_items_item_idx on public.admin_work_items (item_type, item_id);
create index admin_work_items_resolved_idx on public.admin_work_items (resolved_at desc) where resolved_at is not null;

alter table public.admin_work_items enable row level security;
revoke all on public.admin_work_items from public, anon, authenticated;
grant select, insert, update, delete on public.admin_work_items to service_role;

create or replace function public.admin_scoped_work_items(p_admin_id uuid, p_region_id uuid default null)
returns setof public.admin_work_items
language sql stable set search_path = public
as $$
  select w.*
  from public.admin_work_items w
  where public.admin_sees_everything(p_admin_id, p_region_id)
    or w.vendor_id in (select v.id from public.admin_scoped_vendors(p_admin_id, p_region_id) v);
$$;

-- Past decisions, from the audit log. Reviews deleted before this have no
-- kitchen on record, so only global admins see those.
insert into public.admin_work_items
  (item_type, item_id, vendor_id, claimed_by, claimed_at, resolved_by, resolved_at, resolution, reason, snapshot)
select m.item_type, l.target_id,
       case m.item_type
         when 'review' then (select r.vendor_id from public.reviews r where r.id = l.target_id)
         when 'vendor_application' then (select v.id from public.vendors v where v.id = l.target_id)
         when 'driver_application' then (select d.vendor_id from public.vendor_delivery_profiles d where d.id = l.target_id)
         else (select t.vendor_id from public.vendor_team_drivers t where t.id = l.target_id)
       end,
       a.id, l.created_at, a.id, l.created_at, m.resolution, l.reason,
       jsonb_strip_nulls(jsonb_build_object(
         'from_audit_log', true,
         'actor_name', case when a.id is null then (select p.full_name from public.profiles p where p.id = l.actor_profile_id) end
       ))
from public.audit_log l
join (values
  ('review_restored', 'review', 'restored'),
  ('review_kept', 'review', 'kept'),
  ('review_deleted', 'review', 'deleted'),
  ('vendor_approved', 'vendor_application', 'approved'),
  ('vendor_rejected', 'vendor_application', 'rejected'),
  ('delivery_profile_approved', 'driver_application', 'approved'),
  ('delivery_profile_rejected', 'driver_application', 'rejected'),
  ('team_driver_approved', 'family_driver_application', 'approved'),
  ('team_driver_rejected', 'family_driver_application', 'rejected')
) as m (action, item_type, resolution) on m.action = l.action
left join public.admin_users a on a.profile_id = l.actor_profile_id
where l.target_id is not null;

-- 5. Claim, release, resolve -----------------------------------------------------------
-- Error codes the site maps to HTTP statuses: P0002 = not found (or not in
-- your area), P0001 = someone else has it / already decided / claim it first,
-- 22023 = bad input.

create or replace function public.admin_level_rank(p_level public.admin_level)
returns int
language sql immutable set search_path = public
as $$
  select case p_level when 'global' then 3 when 'regional_edit' then 2 when 'regional_view' then 2 else 1 end;
$$;

-- The item's kitchen, and whether it is waiting on an admin. Raises unless it
-- exists and its kitchen is in the admin's scope.
create or replace function public.admin_work_item_target(
  p_admin_id uuid, p_item_type text, p_item_id uuid, out vendor_id uuid, out is_pending boolean
)
language plpgsql stable set search_path = public
as $$
begin
  case p_item_type
    when 'review' then
      select r.vendor_id,
             r.is_flagged or exists (
               select 1 from public.review_kitchen_flags f where f.review_id = r.id and f.resolved_at is null
             )
        into vendor_id, is_pending
        from public.reviews r where r.id = p_item_id;
    when 'vendor_application' then
      select v.id, v.status = 'pending_review' into vendor_id, is_pending
        from public.vendors v where v.id = p_item_id;
    when 'driver_application' then
      select d.vendor_id, d.status = 'delivery_pending_review' into vendor_id, is_pending
        from public.vendor_delivery_profiles d where d.id = p_item_id;
    when 'family_driver_application' then
      select t.vendor_id, t.status = 'pending_review' into vendor_id, is_pending
        from public.vendor_team_drivers t where t.id = p_item_id;
    else
      raise exception 'Unknown item type "%"', p_item_type using errcode = '22023';
  end case;

  if vendor_id is null
     or vendor_id not in (select v.id from public.admin_scoped_vendors(p_admin_id) v) then
    raise exception 'This item wasn''t found' using errcode = 'P0002';
  end if;
end;
$$;

-- Who may take a claim from its holder: a higher level (global over regional
-- over local), or anyone in scope when the holder can no longer act on it.
create or replace function public.admin_can_take_over(p_admin_id uuid, p_holder_id uuid, p_vendor_id uuid)
returns boolean
language sql stable set search_path = public
as $$
  select coalesce((
    select not h.is_active
      or h.id = me.id
      or public.admin_level_rank(me.level) > public.admin_level_rank(h.level)
      or p_vendor_id not in (select v.id from public.admin_scoped_vendors(h.id) v)
    from public.admin_users h, public.admin_users me
    where h.id = p_holder_id and me.id = p_admin_id and me.is_active
  ), p_holder_id is null);
$$;

create or replace function public.admin_claim_item(p_admin_id uuid, p_item_type text, p_item_id uuid)
returns void
language plpgsql set search_path = public
as $$
declare
  v_target record;
  v_item public.admin_work_items;
  v_taken_from uuid;
  v_holder text;
begin
  select * into v_target from public.admin_work_item_target(p_admin_id, p_item_type, p_item_id);
  if not v_target.is_pending then
    raise exception 'This has already been decided. Refresh the page.' using errcode = 'P0001';
  end if;

  insert into public.admin_work_items (item_type, item_id, vendor_id, claimed_by)
  values (p_item_type, p_item_id, v_target.vendor_id, p_admin_id)
  on conflict (item_type, item_id) where resolved_at is null do nothing
  returning * into v_item;

  if v_item.id is null then
    select * into v_item from public.admin_work_items
      where item_type = p_item_type and item_id = p_item_id and resolved_at is null
      for update;
    if not found then
      raise exception 'Someone else just changed this. Refresh the page.' using errcode = 'P0001';
    end if;
    if v_item.claimed_by = p_admin_id then
      return;
    end if;
    if not public.admin_can_take_over(p_admin_id, v_item.claimed_by, v_target.vendor_id) then
      select full_name into v_holder from public.admin_users where id = v_item.claimed_by;
      raise exception '% already claimed this.', v_holder using errcode = 'P0001';
    end if;
    v_taken_from := v_item.claimed_by;
    update public.admin_work_items
      set claimed_by = p_admin_id, claimed_at = now(), vendor_id = v_target.vendor_id
      where id = v_item.id;
  end if;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, metadata)
  select a.profile_id, 'work_item_claimed', 'admin_work_items', v_item.id,
         jsonb_build_object('item_type', p_item_type, 'item_id', p_item_id, 'taken_from', v_taken_from)
  from public.admin_users a where a.id = p_admin_id;
end;
$$;

create or replace function public.admin_release_item(p_admin_id uuid, p_item_type text, p_item_id uuid)
returns void
language plpgsql set search_path = public
as $$
declare
  v_target record;
  v_item public.admin_work_items;
begin
  select * into v_target from public.admin_work_item_target(p_admin_id, p_item_type, p_item_id);

  select * into v_item from public.admin_work_items
    where item_type = p_item_type and item_id = p_item_id and resolved_at is null
    for update;
  if not found then
    return;
  end if;
  if not public.admin_can_take_over(p_admin_id, v_item.claimed_by, v_target.vendor_id) then
    raise exception 'Only the admin who claimed this, or a higher level, can release it.' using errcode = 'P0001';
  end if;
  delete from public.admin_work_items where id = v_item.id;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, metadata)
  select a.profile_id, 'work_item_released', 'admin_work_items', v_item.id,
         jsonb_build_object('item_type', p_item_type, 'item_id', p_item_id, 'claimed_by', v_item.claimed_by)
  from public.admin_users a where a.id = p_admin_id;
end;
$$;

-- Locks and returns the caller's open claim; raises unless the item is still
-- waiting and the caller holds it.
create or replace function public.admin_require_claim(p_admin_id uuid, p_item_type text, p_item_id uuid)
returns public.admin_work_items
language plpgsql set search_path = public
as $$
declare
  v_target record;
  v_item public.admin_work_items;
  v_holder text;
begin
  select * into v_item from public.admin_work_items
    where item_type = p_item_type and item_id = p_item_id and resolved_at is null
    for update;

  -- Read after the lock, so a decision that just committed is seen.
  select * into v_target from public.admin_work_item_target(p_admin_id, p_item_type, p_item_id);
  if not v_target.is_pending then
    raise exception 'This has already been decided. Refresh the page.' using errcode = 'P0001';
  end if;
  if v_item.id is null then
    raise exception 'Claim this first.' using errcode = 'P0001';
  end if;
  if v_item.claimed_by is distinct from p_admin_id then
    select full_name into v_holder from public.admin_users where id = v_item.claimed_by;
    raise exception '% has claimed this.', coalesce(v_holder, 'Someone else') using errcode = 'P0001';
  end if;
  return v_item;
end;
$$;

-- p_action: 'keep' (or restore, if it was hidden) / 'delete'.
create or replace function public.admin_resolve_review(p_admin_id uuid, p_review_id uuid, p_action text)
returns text
language plpgsql set search_path = public
as $$
declare
  v_item public.admin_work_items;
  v_review public.reviews;
  v_kitchen_reason text;
  v_resolution text;
begin
  if p_action is null or p_action not in ('keep', 'delete') then
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  v_item := public.admin_require_claim(p_admin_id, 'review', p_review_id);
  select * into v_review from public.reviews where id = p_review_id for update;
  select f.reason into v_kitchen_reason
    from public.review_kitchen_flags f where f.review_id = p_review_id and f.resolved_at is null;

  v_resolution := case when p_action = 'delete' then 'deleted' when v_review.is_flagged then 'restored' else 'kept' end;

  update public.admin_work_items
    set resolved_by = p_admin_id, resolved_at = now(), resolution = v_resolution, vendor_id = v_review.vendor_id,
        snapshot = jsonb_strip_nulls(jsonb_build_object(
          'customer_profile_id', v_review.customer_profile_id,
          'rating_overall', v_review.rating_overall,
          'body', v_review.body,
          'review_created_at', v_review.created_at,
          'flagged_reason', case when v_review.is_flagged then v_review.flagged_reason end,
          'kitchen_flag_reason', v_kitchen_reason
        ))
    where id = v_item.id;

  if p_action = 'delete' then
    -- review_items and the kitchen's flag cascade. The driver rating is a
    -- separate table with no link back: clear it too, or rate_delivery_claim's
    -- one-time guard blocks a new rating on a resubmitted review.
    delete from public.reviews where id = p_review_id;
    update public.delivery_claims
      set customer_rating = null, customer_rating_comment = null
      where vendor_suborder_id = v_review.vendor_suborder_id;
  else
    -- Keeping it answers the kitchen's own flag too (0092).
    update public.review_kitchen_flags set resolved_at = now() where review_id = p_review_id and resolved_at is null;
    update public.reviews set is_flagged = false, flagged_reason = null where id = p_review_id;
  end if;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id)
  select a.profile_id, 'review_' || v_resolution, 'reviews', p_review_id
  from public.admin_users a where a.id = p_admin_id;
  return v_resolution;
end;
$$;

-- Approve, or reject with a reason, any of the three application types.
create or replace function public.admin_resolve_application(
  p_admin_id uuid, p_item_type text, p_item_id uuid, p_approve boolean, p_reason text default null
)
returns void
language plpgsql set search_path = public
as $$
declare
  v_item public.admin_work_items;
  v_reason text := case when p_approve then null else nullif(btrim(p_reason), '') end;
  v_table text;
  v_action text;
begin
  if p_approve is null or p_item_type = 'review' then
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  if not p_approve and v_reason is null then
    raise exception 'A rejection reason is required' using errcode = '22023';
  end if;
  v_item := public.admin_require_claim(p_admin_id, p_item_type, p_item_id);

  case p_item_type
    when 'vendor_application' then
      -- Approved kitchens stay hidden until they publish; a rejected one goes
      -- back to draft so the cook can fix it and resubmit.
      update public.vendors
        set status = (case when p_approve then 'unpublished' else 'draft' end)::public.vendor_status, rejected_reason = v_reason
        where id = p_item_id;
      v_table := 'vendors';
      v_action := 'vendor';
    when 'driver_application' then
      -- Back to not_started, not delivery_suspended: that one is for drivers
      -- who were approved before.
      update public.vendor_delivery_profiles
        set status = (case when p_approve then 'delivery_active' else 'not_started' end)::public.delivery_profile_status,
            rejected_reason = v_reason
        where id = p_item_id;
      v_table := 'vendor_delivery_profiles';
      v_action := 'delivery_profile';
    when 'family_driver_application' then
      update public.vendor_team_drivers
        set status = (case when p_approve then 'active' else 'rejected' end)::public.team_driver_status,
            rejected_reason = v_reason,
            suspended_reason = case when p_approve then null else suspended_reason end
        where id = p_item_id;
      v_table := 'vendor_team_drivers';
      v_action := 'team_driver';
  end case;

  update public.admin_work_items
    set resolved_by = p_admin_id, resolved_at = now(), reason = v_reason,
        resolution = case when p_approve then 'approved' else 'rejected' end
    where id = v_item.id;

  insert into public.audit_log (actor_profile_id, action, target_table, target_id, reason)
  select a.profile_id, v_action || case when p_approve then '_approved' else '_rejected' end, v_table, p_item_id, v_reason
  from public.admin_users a where a.id = p_admin_id;
end;
$$;

-- 6. Service role only -------------------------------------------------------------------
-- 0010's default privileges grant execute to anon and authenticated.

do $$
declare
  v_fn regprocedure;
begin
  for v_fn in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'guard_founder_admin', 'sync_admin_profile_role',
        'admin_sees_everything', 'admin_scoped_vendors', 'admin_scoped_regions', 'admin_scoped_orders',
        'admin_scoped_suborders', 'admin_scoped_reviews', 'admin_scoped_profiles', 'admin_scoped_work_items',
        'admin_order_fully_in_scope', 'admin_level_rank', 'admin_work_item_target', 'admin_can_take_over',
        'admin_claim_item', 'admin_release_item', 'admin_require_claim', 'admin_resolve_review', 'admin_resolve_application'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to service_role', v_fn);
  end loop;
end;
$$;
