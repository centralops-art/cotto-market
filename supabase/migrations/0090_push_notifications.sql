-- 0090: push notifications (HANDOFF.md §63 group 6).
-- Founder, 2026-12-07: push for order updates, messages on an order,
-- waitlist restocks, and new delivery jobs (on-duty drivers in the job's
-- region, every time a job enters the pool, including after a release, once
-- per job per cycle). One setting per event type; each person picks a sound
-- (six of Cotto's own, default "two-tone", or the phone's own). Receipts and
-- refund emails always go out. No new SMS types (A2P scope unchanged).
--
-- * push_tokens: one row per device (Expo push token). register_push_token()
--   moves a token to whoever signs in on that device.
-- * notification_settings: one row per person; no row = defaults.
-- * Messages and delivery jobs are pushed from triggers here (pg_net ->
--   send-push function, service role, same vault secrets as the crons).
--   Order updates and waitlist are pushed from their existing functions.
-- * delivery_job_alerts: (job, cycle) already pushed, so each cycle pushes
--   once however many writes touch the job.
-- Additive: older builds never touch these tables.

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique check (char_length(token) between 10 and 200),
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index push_tokens_profile_id_idx on public.push_tokens (profile_id);

alter table public.push_tokens enable row level security;
create policy push_tokens_owner_read on public.push_tokens
  for select to authenticated using (profile_id = auth.uid());
revoke all on public.push_tokens from anon, authenticated;
grant select on public.push_tokens to authenticated;

-- Saves this device's token for the signed-in person (taking it from anyone
-- who used the device before). Guests (anonymous sign-in) get no pushes.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return;
  end if;
  insert into public.push_tokens (profile_id, token, platform)
  values (auth.uid(), p_token, p_platform)
  on conflict (token) do update
    set profile_id = excluded.profile_id, platform = excluded.platform, last_seen_at = now();
end;
$$;

-- Sign-out: stop pushing this person's notifications to this device.
create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and profile_id = auth.uid();
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

create table public.notification_settings (
  profile_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  -- push | text_email (today's texts, if opted in, and emails) | off
  order_updates text not null default 'push' check (order_updates in ('push', 'text_email', 'off')),
  messages text not null default 'push' check (messages in ('push', 'off')),
  -- push | email | off
  waitlist text not null default 'push' check (waitlist in ('push', 'email', 'off')),
  delivery_jobs text not null default 'push' check (delivery_jobs in ('push', 'off')),
  sound text not null default 'two-tone'
    check (sound in ('default', 'two-tone', 'kitchen-bell', 'order-up', 'marimba', 'pop', 'soft-rise')),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.notification_settings
  for each row execute function public.set_updated_at();

alter table public.notification_settings enable row level security;
create policy notification_settings_owner on public.notification_settings
  for all to authenticated
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());
revoke all on public.notification_settings from anon;
grant select, insert, update on public.notification_settings to authenticated;

-- Soft-deleted accounts (§25) stop getting pushes.
create or replace function public.profiles_delete_push_tokens()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_tokens where profile_id = new.id;
  return null;
end;
$$;

create trigger profiles_delete_push_tokens
  after update of status on public.profiles
  for each row
  when (new.status = 'deleted' and old.status is distinct from 'deleted')
  execute function public.profiles_delete_push_tokens();

-- Calls the send-push function. Never blocks the write that caused it: a
-- missing secret or a pg_net problem is only logged.
create or replace function public.request_push(body jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text;
  key text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';
  if url is null or key is null then
    return;
  end if;
  perform net.http_post(
    url := url || '/functions/v1/send-push',
    headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'),
    body := body
  );
exception when others then
  raise warning 'request_push failed: %', sqlerrm;
end;
$$;

-- New message on an order: push the recipient.
create or replace function public.messages_request_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.request_push(jsonb_build_object('event', 'message', 'message_id', new.id));
  return null;
end;
$$;

create trigger messages_request_push
  after insert on public.messages
  for each row execute function public.messages_request_push();

-- Delivery jobs ----------------------------------------------------------

create table public.delivery_job_alerts (
  job_kind text not null check (job_kind in ('suborder', 'bundle')),
  job_id uuid not null,
  delivery_cycle integer not null,
  created_at timestamptz not null default now(),
  primary key (job_kind, job_id, delivery_cycle)
);
alter table public.delivery_job_alerts enable row level security;
revoke all on public.delivery_job_alerts from anon, authenticated;

-- A single delivery is in the pool: ready, not bundled, no open claim
-- (can_view_pool_suborder without the driver part). Push once per cycle.
create or replace function public.alert_delivery_job_suborder(p_suborder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  so record;
  inserted int;
begin
  select id, delivery_cycle into so
  from public.vendor_suborders s
  where s.id = p_suborder_id
    and s.fulfillment = 'delivery'
    and s.status = 'ready'
    and s.delivery_bundle_id is null
    and not exists (
      select 1 from public.delivery_claims dc where dc.vendor_suborder_id = s.id and dc.released_at is null
    );
  if so.id is null then
    return;
  end if;
  insert into public.delivery_job_alerts (job_kind, job_id, delivery_cycle)
  values ('suborder', so.id, so.delivery_cycle)
  on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted > 0 then
    perform public.request_push(jsonb_build_object('event', 'delivery_job', 'job_kind', 'suborder', 'job_id', so.id));
  end if;
end;
$$;

-- A bundle is in the pool: active, no open claim, a stop ready
-- (can_view_pool_bundle without the driver part). Push once per cycle.
create or replace function public.alert_delivery_job_bundle(p_bundle_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b record;
  inserted int;
begin
  select id, delivery_cycle into b
  from public.delivery_bundles db
  where db.id = p_bundle_id
    and db.status = 'active'
    and not exists (
      select 1 from public.delivery_bundle_claims bc where bc.delivery_bundle_id = db.id and bc.released_at is null
    )
    and exists (
      select 1 from public.vendor_suborders so where so.delivery_bundle_id = db.id and so.status = 'ready'
    );
  if b.id is null then
    return;
  end if;
  insert into public.delivery_job_alerts (job_kind, job_id, delivery_cycle)
  values ('bundle', b.id, b.delivery_cycle)
  on conflict do nothing;
  get diagnostics inserted = row_count;
  if inserted > 0 then
    perform public.request_push(jsonb_build_object('event', 'delivery_job', 'job_kind', 'bundle', 'job_id', b.id));
  end if;
end;
$$;

-- A delivery becomes ready, or comes back after a release (status back to
-- ready and/or a new cycle).
create or replace function public.vendor_suborders_alert_delivery_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.fulfillment = 'delivery' and new.status = 'ready'
     and (tg_op = 'INSERT' or old.status is distinct from 'ready' or old.delivery_cycle is distinct from new.delivery_cycle) then
    if new.delivery_bundle_id is null then
      perform public.alert_delivery_job_suborder(new.id);
    else
      perform public.alert_delivery_job_bundle(new.delivery_bundle_id);
    end if;
  end if;
  return null;
end;
$$;

create trigger vendor_suborders_alert_delivery_job
  after insert or update of status, delivery_cycle on public.vendor_suborders
  for each row execute function public.vendor_suborders_alert_delivery_job();

-- A released bundle starts a new cycle (release_delivery_bundle_claim moves
-- the bundle's cycle last, after the claim is released).
create or replace function public.delivery_bundles_alert_delivery_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.delivery_cycle is distinct from new.delivery_cycle or old.status is distinct from new.status then
    perform public.alert_delivery_job_bundle(new.id);
  end if;
  return null;
end;
$$;

create trigger delivery_bundles_alert_delivery_job
  after update of delivery_cycle, status on public.delivery_bundles
  for each row execute function public.delivery_bundles_alert_delivery_job();

-- A released single delivery: release_delivery_claim sets the claim's
-- released_at; when the suborder itself didn't change (already ready), this
-- catches it.
create or replace function public.delivery_claims_alert_delivery_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.released_at is null and new.released_at is not null and new.delivery_bundle_claim_id is null then
    perform public.alert_delivery_job_suborder(new.vendor_suborder_id);
  end if;
  return null;
end;
$$;

create trigger delivery_claims_alert_delivery_job
  after update of released_at on public.delivery_claims
  for each row execute function public.delivery_claims_alert_delivery_job();

revoke execute on function public.request_push(jsonb) from public, anon, authenticated;
revoke execute on function public.alert_delivery_job_suborder(uuid) from public, anon, authenticated;
revoke execute on function public.alert_delivery_job_bundle(uuid) from public, anon, authenticated;
revoke execute on function public.messages_request_push() from public, anon, authenticated;
revoke execute on function public.vendor_suborders_alert_delivery_job() from public, anon, authenticated;
revoke execute on function public.delivery_bundles_alert_delivery_job() from public, anon, authenticated;
revoke execute on function public.delivery_claims_alert_delivery_job() from public, anon, authenticated;
revoke execute on function public.profiles_delete_push_tokens() from public, anon, authenticated;
