-- 0092: a kitchen's flag no longer hides the review (founder, 2026-12-09).
--
-- report_review (0047/0091) hides a review as soon as anyone reports it.
-- With flagging on the kitchen dashboard, that would let a cook hide every
-- bad review until Central Ops got to it. Now, when the caller owns the
-- kitchen being reviewed, the report is stored in review_kitchen_flags and
-- the review stays public and in the rating until an admin decides. Reports
-- from anyone else still hide the review at once, as before.
--
-- * A separate table, not columns on reviews: reviews rows are public, so a
--   column would show everyone the kitchen's report, and
--   reviews_update_own_or_admin would let the review's author change it.
-- * One flag per review. resolved_at is set when an admin keeps the review;
--   the kitchen can't flag it again after that. Deleting the review removes
--   the flag with it.
-- * Same signature, so the app's Report button gets this with no new build.
--
-- Rollback: re-run 0091's function body; the table can stay.

create table public.review_kitchen_flags (
  review_id uuid primary key references public.reviews (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index review_kitchen_flags_open_idx on public.review_kitchen_flags (created_at) where resolved_at is null;

alter table public.review_kitchen_flags enable row level security;

-- The kitchen and admins can read; nobody writes directly (report_review
-- and the admin site's service role do). 0010's default privileges granted
-- everything, so take that back first.
revoke all on public.review_kitchen_flags from public, anon, authenticated;
grant select on public.review_kitchen_flags to authenticated;
grant select, insert, update, delete on public.review_kitchen_flags to service_role;

create policy review_kitchen_flags_select on public.review_kitchen_flags
  for select to authenticated
  using (
    public.is_ops_admin()
    or exists (select 1 from public.reviews r where r.id = review_id and public.owns_vendor(r.vendor_id))
  );

create or replace function public.report_review(review_id uuid, reason text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_vendor_id uuid;
  v_resolved_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select r.vendor_id into v_vendor_id
  from public.reviews r
  where r.id = report_review.review_id;

  if not found then
    raise exception 'Review not found';
  end if;

  if public.owns_vendor(v_vendor_id) then
    insert into public.review_kitchen_flags (review_id, reason)
    values (report_review.review_id, left(report_review.reason, 500))
    on conflict on constraint review_kitchen_flags_pkey do nothing;

    if not found then
      select f.resolved_at into v_resolved_at
      from public.review_kitchen_flags f
      where f.review_id = report_review.review_id;

      if v_resolved_at is not null then
        raise exception 'Central Ops already checked this review and kept it';
      end if;
      raise exception 'You already flagged this review. Central Ops will check it';
    end if;
    return;
  end if;

  update public.reviews r
  set is_flagged = true, flagged_reason = left(report_review.reason, 500)
  where r.id = report_review.review_id;
end;
$$;

revoke execute on function public.report_review(uuid, text) from public, anon;
grant execute on function public.report_review(uuid, text) to authenticated;
