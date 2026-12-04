-- 0077: US states table for the multi-state framework (HANDOFF.md §54 B, step 1).
--
-- Founder's answers (2026-12-04):
--   * Cooks collect sales tax on their own food sales (Direct charges, §39).
--   * Delivery fees stay untaxed everywhere until the tax advisor confirms
--     a state (delivery_fee_taxed = false for every state; nothing reads it
--     yet, it is where that decision will live).
--   * Kitchens in a state that isn't open are waitlisted (0078).
--   * Retail delivery fees (Colorado, Minnesota style): framework now.
--     Settings live here; checkout use comes in step 4.
--
-- This repo is public: advisor notes and risk ratings are NOT seeded here.
-- `admin_notes` is for the admin to fill in and is hidden from anon and
-- authenticated (column grants, same pattern as system_settings in 0010).
--
-- Only Illinois is open. Wisconsin, New York and Florida are the next test
-- states; the admin opens them (step 6) once the rest of the build is in.

create table public.states (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  name text not null unique,
  is_open boolean not null default false,
  -- Default for a new region in this state. States that span zones use the
  -- most populous one; each region sets its own (0078).
  time_zone text not null,
  -- Cook's state sales tax ID, shown on Payments & Sales Tax (step 5) and
  -- checked by stripe-connect-tax-setup (step 2). tax_id_pattern is matched
  -- after removing spaces and dashes; null means any non-empty value.
  tax_id_label text not null,
  tax_id_pattern text,
  tax_id_example text,
  -- Founder, answer 1: false everywhere until the tax advisor confirms.
  delivery_fee_taxed boolean not null default false,
  -- Retail delivery fee charged per delivery by Cotto (step 4).
  -- rdf_exempt_rule: 'none' = always applies; 'food' = food orders are
  -- exempt (Minnesota); 'all_items_exempt' = exempt only if every item in
  -- the order is exempt from sales tax (Colorado).
  rdf_cents integer not null default 0 check (rdf_cents >= 0),
  rdf_exempt_rule text not null default 'none' check (rdf_exempt_rule in ('none', 'food', 'all_items_exempt')),
  rdf_min_order_cents integer not null default 0 check (rdf_min_order_cents >= 0),
  rdf_effective_from date,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.states is
  'US states + DC: open for kitchens or not, default time zone, cook tax ID wording, delivery fee tax and retail delivery fee settings (HANDOFF §54 B).';
comment on column public.states.admin_notes is
  'Admin-only notes (tax advisor answers etc.). Hidden from anon/authenticated by column grants.';

create trigger set_updated_at before update on public.states
  for each row execute function public.set_updated_at();

-- A time zone name Postgres knows (used for states and regions).
create or replace function public.is_valid_time_zone(p_tz text)
returns boolean
language sql stable
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz);
$$;

create or replace function public.check_time_zone()
returns trigger
language plpgsql
as $$
begin
  if not public.is_valid_time_zone(new.time_zone) then
    raise exception '"%" is not a known time zone (use a name like America/Chicago)', new.time_zone
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger check_time_zone
  before insert or update of time_zone on public.states
  for each row execute function public.check_time_zone();

-- RLS: everyone reads (the app needs open states and tax ID wording), ops
-- admins write. admin_notes is withheld from anon/authenticated below.
alter table public.states enable row level security;

create policy states_select on public.states
  for select to public
  using (true);

create policy states_admin_write on public.states
  for all to authenticated
  using (public.is_ops_admin())
  with check (public.is_ops_admin());

revoke select on public.states from anon, authenticated;
grant select (
  code, name, is_open, time_zone, tax_id_label, tax_id_pattern, tax_id_example,
  delivery_fee_taxed, rdf_cents, rdf_exempt_rule, rdf_min_order_cents, rdf_effective_from,
  created_at, updated_at
) on public.states to anon, authenticated;

-- Seed: 50 states + DC. Generic tax ID wording except Illinois (matches
-- stripe-connect-tax-setup today); the admin refines the rest per state.
insert into public.states (code, name, time_zone, tax_id_label) values
  ('AL', 'Alabama',              'America/Chicago',     'Alabama sales tax account number'),
  ('AK', 'Alaska',               'America/Anchorage',   'Alaska business license number'),
  ('AZ', 'Arizona',              'America/Phoenix',     'Arizona TPT license number'),
  ('AR', 'Arkansas',             'America/Chicago',     'Arkansas sales tax permit number'),
  ('CA', 'California',           'America/Los_Angeles', 'California seller''s permit number'),
  ('CO', 'Colorado',             'America/Denver',      'Colorado sales tax account number'),
  ('CT', 'Connecticut',          'America/New_York',    'Connecticut sales tax permit number'),
  ('DE', 'Delaware',             'America/New_York',    'Delaware business license number'),
  ('DC', 'District of Columbia', 'America/New_York',    'DC sales tax account number'),
  ('FL', 'Florida',              'America/New_York',    'Florida sales tax certificate number'),
  ('GA', 'Georgia',              'America/New_York',    'Georgia sales tax number'),
  ('HI', 'Hawaii',               'Pacific/Honolulu',    'Hawaii GET license number'),
  ('ID', 'Idaho',                'America/Boise',       'Idaho seller''s permit number'),
  ('IL', 'Illinois',             'America/Chicago',     'Illinois Department of Revenue account ID'),
  ('IN', 'Indiana',              'America/Indiana/Indianapolis', 'Indiana sales tax account number'),
  ('IA', 'Iowa',                 'America/Chicago',     'Iowa sales tax permit number'),
  ('KS', 'Kansas',               'America/Chicago',     'Kansas sales tax registration number'),
  ('KY', 'Kentucky',             'America/New_York',    'Kentucky sales tax account number'),
  ('LA', 'Louisiana',            'America/Chicago',     'Louisiana sales tax account number'),
  ('ME', 'Maine',                'America/New_York',    'Maine sales tax registration number'),
  ('MD', 'Maryland',             'America/New_York',    'Maryland sales and use tax number'),
  ('MA', 'Massachusetts',        'America/New_York',    'Massachusetts sales tax registration number'),
  ('MI', 'Michigan',             'America/Detroit',     'Michigan sales tax account number'),
  ('MN', 'Minnesota',            'America/Chicago',     'Minnesota tax ID number'),
  ('MS', 'Mississippi',          'America/Chicago',     'Mississippi sales tax permit number'),
  ('MO', 'Missouri',             'America/Chicago',     'Missouri tax ID number'),
  ('MT', 'Montana',              'America/Denver',      'Montana business registration number'),
  ('NE', 'Nebraska',             'America/Chicago',     'Nebraska sales tax permit number'),
  ('NV', 'Nevada',               'America/Los_Angeles', 'Nevada sales tax permit number'),
  ('NH', 'New Hampshire',        'America/New_York',    'New Hampshire business registration number'),
  ('NJ', 'New Jersey',           'America/New_York',    'New Jersey sales tax certificate of authority number'),
  ('NM', 'New Mexico',           'America/Denver',      'New Mexico CRS identification number'),
  ('NY', 'New York',             'America/New_York',    'New York Certificate of Authority (sales tax ID)'),
  ('NC', 'North Carolina',       'America/New_York',    'North Carolina sales tax account number'),
  ('ND', 'North Dakota',         'America/Chicago',     'North Dakota sales tax permit number'),
  ('OH', 'Ohio',                 'America/New_York',    'Ohio vendor''s license number'),
  ('OK', 'Oklahoma',             'America/Chicago',     'Oklahoma sales tax permit number'),
  ('OR', 'Oregon',               'America/Los_Angeles', 'Oregon business registry number'),
  ('PA', 'Pennsylvania',         'America/New_York',    'Pennsylvania sales tax license number'),
  ('RI', 'Rhode Island',         'America/New_York',    'Rhode Island sales tax permit number'),
  ('SC', 'South Carolina',       'America/New_York',    'South Carolina retail license number'),
  ('SD', 'South Dakota',         'America/Chicago',     'South Dakota sales tax license number'),
  ('TN', 'Tennessee',            'America/Chicago',     'Tennessee sales tax account number'),
  ('TX', 'Texas',                'America/Chicago',     'Texas sales tax permit number'),
  ('UT', 'Utah',                 'America/Denver',      'Utah sales tax account number'),
  ('VT', 'Vermont',              'America/New_York',    'Vermont sales tax account number'),
  ('VA', 'Virginia',             'America/New_York',    'Virginia sales tax account number'),
  ('WA', 'Washington',           'America/Los_Angeles', 'Washington UBI number'),
  ('WV', 'West Virginia',        'America/New_York',    'West Virginia sales tax account number'),
  ('WI', 'Wisconsin',            'America/Chicago',     'Wisconsin seller''s permit number'),
  ('WY', 'Wyoming',              'America/Denver',      'Wyoming sales tax license number');

-- Illinois: open, and the same 8-digit IDOR account ID check as today.
update public.states
  set is_open = true, tax_id_pattern = '^\d{8}$', tax_id_example = '1234-5678'
  where code = 'IL';

-- Retail delivery fees (inactive until the state opens; verify the current
-- amount before opening). Colorado: per delivery, unless every item is
-- exempt from sales tax. Minnesota: on orders of $100+, food exempt.
update public.states
  set rdf_cents = 29, rdf_exempt_rule = 'all_items_exempt'
  where code = 'CO';
update public.states
  set rdf_cents = 50, rdf_exempt_rule = 'food', rdf_min_order_cents = 10000
  where code = 'MN';

do $$
begin
  if (select count(*) from public.states) <> 51 then
    raise exception 'expected 51 states (50 + DC)';
  end if;
end;
$$;
