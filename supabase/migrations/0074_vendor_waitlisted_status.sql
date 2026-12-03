-- 0074: add 'waitlisted' to vendor_status for the region framework
-- (HANDOFF.md §50). A vendor who submits from a kitchen ZIP that no active
-- region covers lands here instead of pending_review, and moves to
-- pending_review once an admin adds their ZIP to a region.
--
-- Own migration/transaction because Postgres forbids using a freshly-added
-- enum value in the same transaction (same reason as 0011). 0075 uses it.

alter type public.vendor_status add value if not exists 'waitlisted';
