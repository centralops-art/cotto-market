-- 0086: phone number verification by text message (HANDOFF.md §61 group E).
-- Founder, 2026-12-06:
--   * new customers verify their phone at signup; anyone changing their
--     number verifies the new one; existing customers aren't interrupted;
--   * codes are sent from Cotto's own Twilio number (founder's choice over
--     Twilio Verify; the message is an account notification);
--   * family / team-member drivers (no login of their own) must have a
--     verified phone on record, kept private to the kitchen and Cotto.
--
-- Everything that marks a phone as verified goes through the `phone-verify`
-- edge function (service role). Clients can't set the verification fields.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column phone_verified_at timestamptz,
  add column phone_verification_exempt boolean not null default false;

comment on column public.profiles.phone_verified_at is
  'When phone was confirmed by a texted code (phone-verify function). Cleared when the phone changes.';
comment on column public.profiles.phone_verification_exempt is
  'True for accounts that had a phone before 0086 (not asked to verify, founder 2026-12-06). Cleared when the phone changes.';

-- Existing accounts with a phone: not interrupted.
update public.profiles set phone_verification_exempt = true where phone is not null;

-- A client may still write `phone` (old builds' signup screen does), but
-- never the verification fields, and a new number is always unverified.
create or replace function public.guard_profile_phone_verification()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;
  if new.phone_verified_at is distinct from old.phone_verified_at
     or new.phone_verification_exempt is distinct from old.phone_verification_exempt then
    raise exception 'Phone verification can only be recorded by the server';
  end if;
  if new.phone is distinct from old.phone then
    new.phone_verified_at := null;
    new.phone_verification_exempt := false;
  end if;
  return new;
end;
$$;

create trigger guard_profile_phone_verification before update on public.profiles
  for each row execute function public.guard_profile_phone_verification();

-- ---------------------------------------------------------------------------
-- Pending codes (service role only: RLS on, no policies, no grants)
-- ---------------------------------------------------------------------------
create table public.phone_verifications (
  id uuid primary key default gen_random_uuid(),
  -- Who asked (the signed-in account).
  profile_id uuid not null references public.profiles (id) on delete cascade,
  purpose text not null check (purpose in ('profile', 'team_member')),
  team_member_id uuid references public.vendor_team_members (id) on delete cascade,
  -- E.164, e.g. +18475551234.
  phone text not null check (phone ~ '^\+1[2-9][0-9]{9}$'),
  -- SHA-256 hex of "<id>:<code>"; the code itself is never stored.
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint phone_verifications_purpose_member check ((purpose = 'team_member') = (team_member_id is not null))
);

create index phone_verifications_profile_created_idx on public.phone_verifications (profile_id, created_at desc);
create index phone_verifications_phone_created_idx on public.phone_verifications (phone, created_at desc);

alter table public.phone_verifications enable row level security;
revoke all on public.phone_verifications from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Team members' verified phones (family drivers). Private: the kitchen's
-- owner and ops admins can read; only the server writes (so saving a phone
-- never sends an approved family driver back to review, which any owner
-- write to vendor_team_drivers does, 0060).
-- ---------------------------------------------------------------------------
create table public.team_member_phones (
  team_member_id uuid primary key references public.vendor_team_members (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  phone text not null check (phone ~ '^\+1[2-9][0-9]{9}$'),
  verified_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index team_member_phones_vendor_id_idx on public.team_member_phones (vendor_id);

alter table public.team_member_phones enable row level security;
revoke all on public.team_member_phones from anon, authenticated;
grant select on public.team_member_phones to authenticated;

create policy team_member_phones_select on public.team_member_phones
  for select to authenticated
  using (public.owns_vendor(vendor_id) or public.is_ops_admin());
