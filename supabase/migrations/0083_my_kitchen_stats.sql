-- 0083: analytics for the kitchen dashboard on the website (HANDOFF.md §59).
--
-- my_kitchen_stats(p_days, p_bucket) returns one jsonb summary for the
-- caller's OWN kitchen (vendors.owner_profile_id = auth.uid()), or null if
-- the caller has no kitchen. A function is needed because a cook can't read
-- the orders table (customer_profile_id) or other people's favorites, and the
-- customer and favorite numbers come from there. It returns counts and
-- totals only: no customer names, ids, contacts or addresses.
--
-- Which orders count: the order is paid or partially refunded and this
-- kitchen's part (vendor_suborders) isn't cancelled or refunded. Same idea as
-- the admin KPIs ("what actually went through"), per kitchen. Refunded parts
-- are counted separately.
--
--   p_days   7, 30, 90 or 365 for the last N days; null for all time.
--   p_bucket 'week' or 'month' for the sales chart.
-- Days, weeks and months are calendar periods in the kitchen's region time
-- zone (America/Chicago if it has no region).
--
-- Additive: nothing else calls it.

create or replace function public.my_kitchen_stats(p_days integer default 30, p_bucket text default 'week')
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_vendor_id uuid;
  v_tz text;
  v_since timestamptz;
  v_bucket text;
  v_result jsonb;
begin
  if p_days is not null and p_days not in (7, 30, 90, 365) then
    raise exception 'p_days must be 7, 30, 90, 365 or null';
  end if;
  v_bucket := case when p_bucket = 'month' then 'month' else 'week' end;

  select v.id, coalesce(r.time_zone, 'America/Chicago')
    into v_vendor_id, v_tz
  from public.vendors v
  left join public.regions r on r.id = v.region_id
  where v.owner_profile_id = auth.uid()
    and v.deleted_at is null
  limit 1;

  if v_vendor_id is null then
    return null;
  end if;

  -- Start of the window: midnight, kitchen time, (p_days - 1) days ago, so
  -- "last 7 days" is today plus the 6 days before it.
  v_since := case
    when p_days is null then null
    else (date_trunc('day', now() at time zone v_tz) - make_interval(days => p_days - 1)) at time zone v_tz
  end;

  with counted as (
    select so.id, so.subtotal_cents, so.fulfillment, so.created_at, o.customer_profile_id
    from public.vendor_suborders so
    join public.orders o on o.id = so.order_id
    where so.vendor_id = v_vendor_id
      and o.status in ('paid', 'partially_refunded')
      and so.status not in ('cancelled', 'refunded')
  ),
  in_window as (
    select * from counted where v_since is null or created_at >= v_since
  ),
  -- Each customer's first counted order with this kitchen (all time), to
  -- tell new customers from returning ones.
  first_orders as (
    select customer_profile_id, min(created_at) as first_at, count(*) as all_time_orders
    from counted
    group by customer_profile_id
  ),
  window_customers as (
    select distinct w.customer_profile_id, f.first_at, f.all_time_orders
    from in_window w
    join first_orders f using (customer_profile_id)
  )
  select jsonb_build_object(
    'vendor_id', v_vendor_id,
    'time_zone', v_tz,
    'days', p_days,
    'bucket', v_bucket,
    'since', v_since,
    'totals', (
      select jsonb_build_object(
        'orders', count(*),
        'sales_cents', coalesce(sum(subtotal_cents), 0),
        'avg_order_cents', coalesce(round(avg(subtotal_cents)), 0),
        'pickup_orders', count(*) filter (where fulfillment = 'pickup'),
        'delivery_orders', count(*) filter (where fulfillment = 'delivery')
      )
      from in_window
    ),
    'refunded_orders', (
      select count(*)
      from public.vendor_suborders so
      join public.orders o on o.id = so.order_id
      where so.vendor_id = v_vendor_id
        and o.status in ('paid', 'refunded', 'partially_refunded')
        and so.status = 'refunded'
        and (v_since is null or so.created_at >= v_since)
    ),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object('period_start', period_start, 'orders', orders, 'sales_cents', sales_cents)
                                order by period_start), '[]'::jsonb)
      from (
        select (date_trunc(v_bucket, created_at at time zone v_tz))::date as period_start,
               count(*) as orders,
               sum(subtotal_cents) as sales_cents
        from in_window
        group by 1
      ) s
    ),
    'top_dishes', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'quantity', quantity, 'sales_cents', sales_cents)
                                order by quantity desc, sales_cents desc, name), '[]'::jsonb)
      from (
        -- Grouped by the dish when it still exists (its current name), else
        -- by the name on the order, so renamed dishes stay one row.
        select coalesce(mi.name, oi.name_snapshot) as name,
               sum(oi.quantity) as quantity,
               sum(oi.quantity * oi.unit_price_cents) as sales_cents
        from public.order_items oi
        join in_window w on w.id = oi.vendor_suborder_id
        left join public.menu_items mi on mi.id = oi.menu_item_id
        group by coalesce(oi.menu_item_id::text, oi.name_snapshot), coalesce(mi.name, oi.name_snapshot)
        order by quantity desc, sales_cents desc
        limit 10
      ) d
    ),
    'customers', (
      select jsonb_build_object(
        'total', count(*),
        'new', count(*) filter (where v_since is null or first_at >= v_since),
        'returning', count(*) filter (where v_since is not null and first_at < v_since),
        'repeat', count(*) filter (where all_time_orders >= 2)
      )
      from window_customers
    ),
    'reviews', (
      select jsonb_build_object(
        'count', count(*),
        'average', round(avg(rating_overall)::numeric, 2),
        'in_window', count(*) filter (where v_since is null or created_at >= v_since)
      )
      from public.reviews
      where vendor_id = v_vendor_id and not is_flagged
    ),
    'recent_reviews', (
      select coalesce(jsonb_agg(jsonb_build_object('rating', rating_overall, 'body', body, 'created_at', created_at)
                                order by created_at desc), '[]'::jsonb)
      from (
        select rating_overall, body, created_at
        from public.reviews
        where vendor_id = v_vendor_id and not is_flagged
        order by created_at desc
        limit 5
      ) rr
    ),
    'favorites', jsonb_build_object(
      'kitchen', (select count(*) from public.favorites where vendor_id = v_vendor_id and menu_item_id is null),
      'dishes', (
        select count(*)
        from public.favorites f
        join public.menu_items mi on mi.id = f.menu_item_id
        where mi.vendor_id = v_vendor_id and mi.deleted_at is null
      )
    )
  )
  into v_result;

  return v_result;
end;
$$;

revoke execute on function public.my_kitchen_stats(integer, text) from public, anon;
grant execute on function public.my_kitchen_stats(integer, text) to authenticated;
