-- 0091: close anonymous access to report_review (security review 2026-12-08).
--
-- 0047 granted execute to authenticated but never revoked it from PUBLIC or
-- anon, and 0010's `alter default privileges ... grant execute on functions
-- to anon` had already granted anon execute on it anyway. Because the
-- function is SECURITY DEFINER with no caller check, anyone holding the
-- public anon key could flag any review (hiding it from public display) and
-- overwrite the flagged_reason moderators see. 0047's own verification only
-- covered a signed-in stranger, which is the intended behavior.
--
-- Fix, same pattern as 0067/0072/0082-0090:
--   1. revoke execute from public and anon, grant only to authenticated;
--   2. an in-function auth.uid() check, so a future blanket grant (like
--      0010's) can't silently reopen this;
--   3. cap reason at 500 characters, so a caller can't store an unbounded
--      string in flagged_reason.
-- Signature and return type are unchanged: no client or generated-type change.

create or replace function public.report_review(review_id uuid, reason text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  update public.reviews
  set is_flagged = true, flagged_reason = left(reason, 500)
  where id = review_id;

  if not found then
    raise exception 'Review not found';
  end if;
end;
$$;

revoke execute on function public.report_review(uuid, text) from public, anon;
grant execute on function public.report_review(uuid, text) to authenticated;
