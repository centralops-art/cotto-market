-- 0088: customers' saved delivery addresses (HANDOFF.md §63 group 4).
-- Founder, 2026-12-07: optional; up to 3 per customer, each with a label
-- only that customer sees; one is the default; the cart suggests them, most
-- recently used first.
--
-- * Owner only: no admin or vendor read (the label is private). Guests on
--   an anonymous sign-in (0024) can't save addresses.
-- * Saved only after the app's street-level check (§58 group 4), so lat/lng
--   are required: picking a saved address needs no new lookup.
-- * Defaults: the first address becomes the default; making one default
--   clears the others; deleting the default promotes the most recently used.
-- * Account deletion is a soft delete (profiles.status = 'deleted', §25),
--   so a trigger removes the addresses then.
-- Additive: older builds never touch this table.

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 30),
  line1 text not null check (char_length(btrim(line1)) between 1 and 200),
  line2 text check (line2 is null or char_length(line2) <= 60),
  city text not null check (char_length(btrim(city)) between 1 and 100),
  state text not null check (state ~ '^[A-Z]{2}$'),
  zip text not null check (zip ~ '^[0-9]{5}$'),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  instructions text check (instructions is null or char_length(instructions) <= 500),
  is_default boolean not null default false,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customer_addresses_profile_id_idx on public.customer_addresses (profile_id);
create unique index customer_addresses_one_default on public.customer_addresses (profile_id) where is_default;

create trigger set_updated_at before update on public.customer_addresses
  for each row execute function public.set_updated_at();

-- Limit, first-is-default, single default, owner can't change.
create or replace function public.customer_addresses_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing int;
begin
  if tg_op = 'UPDATE' then
    new.profile_id := old.profile_id;
  else
    -- Serialize a customer's inserts so two at once can't pass the limit.
    perform pg_advisory_xact_lock(hashtextextended('customer_addresses:' || new.profile_id::text, 0));
    select count(*) into existing from public.customer_addresses where profile_id = new.profile_id;
    if existing >= 3 then
      raise exception using errcode = 'check_violation', message = 'You can save up to 3 addresses. Delete one first.';
    end if;
    if existing = 0 then
      new.is_default := true;
    end if;
  end if;

  new.label := btrim(new.label);
  if new.is_default and (tg_op = 'INSERT' or not old.is_default) then
    update public.customer_addresses
      set is_default = false
      where profile_id = new.profile_id and is_default and id <> new.id;
  end if;
  return new;
end;
$$;

create trigger customer_addresses_before_write
  before insert or update on public.customer_addresses
  for each row execute function public.customer_addresses_before_write();

create or replace function public.customer_addresses_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_default then
    update public.customer_addresses
      set is_default = true
      where id = (
        select id from public.customer_addresses
        where profile_id = old.profile_id
        order by last_used_at desc nulls last, created_at desc
        limit 1
      );
  end if;
  return null;
end;
$$;

create trigger customer_addresses_after_delete
  after delete on public.customer_addresses
  for each row execute function public.customer_addresses_after_delete();

-- Soft-deleted accounts lose their saved addresses.
create or replace function public.profiles_delete_saved_addresses()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.customer_addresses where profile_id = new.id;
  return null;
end;
$$;

create trigger profiles_delete_saved_addresses
  after update of status on public.profiles
  for each row
  when (new.status = 'deleted' and old.status is distinct from 'deleted')
  execute function public.profiles_delete_saved_addresses();

alter table public.customer_addresses enable row level security;

create policy customer_addresses_owner on public.customer_addresses
  for all to authenticated
  using (profile_id = auth.uid() and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false)
  with check (profile_id = auth.uid() and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false);

revoke all on public.customer_addresses from anon;
grant select, insert, update, delete on public.customer_addresses to authenticated;

revoke execute on function public.customer_addresses_before_write() from public, anon, authenticated;
revoke execute on function public.customer_addresses_after_delete() from public, anon, authenticated;
revoke execute on function public.profiles_delete_saved_addresses() from public, anon, authenticated;
