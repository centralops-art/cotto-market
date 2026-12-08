-- 0089: menu item customizations (HANDOFF.md §63 group 5).
-- Founder, 2026-12-07: kitchens add option groups to a dish (sizes, sides,
-- condiments with None/Lite/Regular/Extra amounts, ...), each choice free or
-- with an upcharge, plus an optional special-instructions note (140 max) the
-- kitchen can turn off.
--
-- * menu_items.option_groups (jsonb list) and allow_special_instructions.
--   menu_option_groups_problem() validates the list on every write;
--   packages/shared/src/menu-options.ts mirrors it for the editors.
-- * cart_items.customization holds the customer's picks. The 0022 price
--   trigger now resolves them against the live dish: checks them, stores the
--   names and upcharges, and sets unit_price_cents = dish price + upcharges.
--   A client still can't set its own price.
-- * reprice_cart() re-runs that for a cart (checkout calls it first), so a
--   dish whose choices changed since it was added is caught, not charged.
-- * Older app builds send customization {}: fine for dishes without a
--   required group (the defaults apply); blocked with an "update the app"
--   message for dishes that have one (founder's answer 11).
-- Additive for older builds otherwise: new columns have defaults.

alter table public.menu_items
  add column option_groups jsonb not null default '[]'::jsonb,
  add column allow_special_instructions boolean not null default true;

-- Whole-number JSON value, or null.
create or replace function public.menu_option_int(v jsonb)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(v) = 'number' and (v::text)::numeric = trunc((v::text)::numeric)
      and abs((v::text)::numeric) < 1000000000
    then (v::text)::numeric::integer
  end;
$$;

create or replace function public.menu_option_trim(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(t, ''), '^\s+|\s+$', '', 'g');
$$;

-- Why a dish's option groups can't be saved, or null. Same checks and
-- messages as optionGroupsProblem in packages/shared/src/menu-options.ts.
create or replace function public.menu_option_groups_problem(groups jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  g jsonb;
  o jsonb;
  label text;
  gids text[] := '{}';
  oids text[];
  defaults int;
  n_opts int;
  gmin int;
  gmax int;
  cents int;
begin
  if groups is null or jsonb_typeof(groups) <> 'array' then
    return 'Options must be a list.';
  end if;
  if jsonb_array_length(groups) > 12 then
    return 'A dish can have up to 12 option groups.';
  end if;

  for g in select value from jsonb_array_elements(groups) loop
    if jsonb_typeof(g) <> 'object' then
      return 'Options must be a list.';
    end if;
    if jsonb_typeof(g -> 'id') is distinct from 'string' or (g ->> 'id') !~ '^[A-Za-z0-9_-]+$'
       or char_length(g ->> 'id') > 40 or (g ->> 'id') = any (gids) then
      return 'An option group has a bad id. Remove it and add it again.';
    end if;
    gids := gids || (g ->> 'id');

    if jsonb_typeof(g -> 'name') is distinct from 'string' or public.menu_option_trim(g ->> 'name') = '' then
      return 'Each option group needs a name.';
    end if;
    if char_length(public.menu_option_trim(g ->> 'name')) > 40 then
      return 'Group and choice names can be up to 40 characters.';
    end if;
    label := public.menu_option_trim(g ->> 'name');

    if jsonb_typeof(g -> 'amounts') is distinct from 'boolean' then
      return format('"%s" is missing its amounts setting.', label);
    end if;
    if jsonb_typeof(g -> 'options') is distinct from 'array' or jsonb_array_length(g -> 'options') = 0 then
      return format('"%s" needs at least one choice.', label);
    end if;
    n_opts := jsonb_array_length(g -> 'options');
    if n_opts > 20 then
      return format('"%s" can have up to 20 choices.', label);
    end if;

    gmin := public.menu_option_int(g -> 'min');
    if gmin is null or gmin < 0 then
      return format('"%s" has a bad minimum.', label);
    end if;
    if jsonb_typeof(g -> 'max') = 'null' then
      gmax := null;
    else
      gmax := public.menu_option_int(g -> 'max');
      if gmax is null or gmax < 1 then
        return format('"%s" has a bad maximum.', label);
      end if;
    end if;
    if gmin > coalesce(gmax, n_opts) or gmin > n_opts then
      return format('"%s" asks for more picks than it allows.', label);
    end if;

    oids := '{}';
    defaults := 0;
    for o in select value from jsonb_array_elements(g -> 'options') loop
      if jsonb_typeof(o) <> 'object' then
        return format('"%s" has a bad choice.', label);
      end if;
      if jsonb_typeof(o -> 'id') is distinct from 'string' or (o ->> 'id') !~ '^[A-Za-z0-9_-]+$'
         or char_length(o ->> 'id') > 40 or (o ->> 'id') = any (oids) then
        return format('A choice in "%s" has a bad id. Remove it and add it again.', label);
      end if;
      oids := oids || (o ->> 'id');

      if jsonb_typeof(o -> 'name') is distinct from 'string' or public.menu_option_trim(o ->> 'name') = '' then
        return format('Each choice in "%s" needs a name.', label);
      end if;
      if char_length(public.menu_option_trim(o ->> 'name')) > 40 then
        return 'Group and choice names can be up to 40 characters.';
      end if;

      cents := public.menu_option_int(o -> 'price_cents');
      if cents is null or cents < 0 or cents > 10000 then
        return 'Upcharges can be $0 to $100.';
      end if;
      if o ? 'extra_price_cents' and not (jsonb_typeof(o -> 'extra_price_cents') = 'number' and (o ->> 'extra_price_cents')::numeric = 0) then
        if not (g ->> 'amounts')::boolean then
          return 'Only groups with amounts can charge for Extra.';
        end if;
        cents := public.menu_option_int(o -> 'extra_price_cents');
        if cents is null or cents < 0 or cents > 10000 then
          return 'Upcharges can be $0 to $100.';
        end if;
      end if;
      if o ? 'is_default' and jsonb_typeof(o -> 'is_default') <> 'boolean' then
        return format('"%s" has a bad default.', label);
      end if;
      if coalesce((o ->> 'is_default')::boolean, false) then
        defaults := defaults + 1;
      end if;
    end loop;

    if gmax is not null and defaults > gmax then
      return format('"%s" has more defaults than it allows picks.', label);
    end if;
  end loop;
  return null;
end;
$$;

create or replace function public.menu_items_check_options()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  problem text := public.menu_option_groups_problem(new.option_groups);
begin
  if problem is not null then
    raise exception using errcode = 'check_violation', message = problem;
  end if;
  return new;
end;
$$;

create trigger menu_items_check_options
  before insert or update of option_groups on public.menu_items
  for each row execute function public.menu_items_check_options();

-- Resolves a customer's picks against a dish's (valid) option groups. Returns
-- {v, groups, lines, upcharge_cents[, note]}; raises check_violation with a
-- customer-facing message. Same rules as resolveCustomization in
-- packages/shared/src/menu-options.ts.
create or replace function public.resolve_menu_customization(groups jsonb, allow_note boolean, input jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  changed constant text := 'The choices for this dish have changed. Remove it from your cart and add it again.';
  is_v1 boolean := jsonb_typeof(input) = 'object' and (input -> 'v') = '1'::jsonb;
  picks_by_group jsonb;
  g jsonb;
  o jsonb;
  p jsonb;
  picks jsonb;
  chosen jsonb;
  amounts boolean;
  lvl text;
  picked int;
  gmin int;
  gmax int;
  gname text;
  k text;
  price int;
  kept jsonb;
  out_groups jsonb := '{}'::jsonb;
  out_lines jsonb := '[]'::jsonb;
  upcharge int := 0;
  note text;
  result jsonb;
begin
  is_v1 := coalesce(is_v1, false);
  if not is_v1 and exists (
    select 1 from jsonb_array_elements(groups) x where (x.value ->> 'min')::int >= 1
  ) then
    raise exception using errcode = 'check_violation',
      message = 'This dish has choices to make. Please update the Cotto app to order it.';
  end if;

  picks_by_group := case when is_v1 and jsonb_typeof(input -> 'groups') = 'object' then input -> 'groups' else '{}'::jsonb end;
  for k in select jsonb_object_keys(picks_by_group) loop
    if not exists (select 1 from jsonb_array_elements(groups) x where x.value ->> 'id' = k) then
      raise exception using errcode = 'check_violation', message = changed;
    end if;
  end loop;

  for g in select value from jsonb_array_elements(groups) loop
    gmin := (g ->> 'min')::int;
    gmax := case when jsonb_typeof(g -> 'max') = 'number' then (g ->> 'max')::int end;
    gname := g ->> 'name';
    amounts := (g ->> 'amounts')::boolean;

    if picks_by_group ? (g ->> 'id') then
      picks := picks_by_group -> (g ->> 'id');
      if jsonb_typeof(picks) <> 'array' then
        raise exception using errcode = 'check_violation', message = changed;
      end if;
    else
      -- A group the customer never saw (added since) can't be required.
      if is_v1 and gmin >= 1 then
        raise exception using errcode = 'check_violation', message = changed;
      end if;
      select coalesce(jsonb_agg(
               case when amounts then jsonb_build_object('option_id', x.value ->> 'id', 'level', 'regular')
                    else jsonb_build_object('option_id', x.value ->> 'id') end
               order by x.ord), '[]'::jsonb)
        into picks
        from jsonb_array_elements(g -> 'options') with ordinality as x(value, ord)
        where coalesce((x.value ->> 'is_default')::boolean, false);
    end if;

    chosen := '{}'::jsonb;
    for p in select value from jsonb_array_elements(picks) loop
      if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'option_id') is distinct from 'string'
         or chosen ? (p ->> 'option_id')
         or not exists (select 1 from jsonb_array_elements(g -> 'options') x where x.value ->> 'id' = p ->> 'option_id') then
        raise exception using errcode = 'check_violation', message = changed;
      end if;
      if amounts then
        if coalesce(jsonb_typeof(p -> 'level'), 'null') = 'null' then
          lvl := 'regular';
        elsif jsonb_typeof(p -> 'level') = 'string' and (p ->> 'level') in ('none', 'lite', 'regular', 'extra') then
          lvl := p ->> 'level';
        else
          raise exception using errcode = 'check_violation', message = changed;
        end if;
        chosen := chosen || jsonb_build_object(p ->> 'option_id', lvl);
      else
        if p ? 'level' then
          raise exception using errcode = 'check_violation', message = changed;
        end if;
        chosen := chosen || jsonb_build_object(p ->> 'option_id', null);
      end if;
    end loop;

    select count(*) into picked from jsonb_each(chosen) e where e.value is distinct from '"none"'::jsonb;
    if picked < gmin then
      raise exception using errcode = 'check_violation', message = case when gmin = 1
        then format('Choose an option for "%s".', gname)
        else format('Choose at least %s for "%s".', gmin, gname) end;
    end if;
    if gmax is not null and picked > gmax then
      raise exception using errcode = 'check_violation', message = case when gmax = 1
        then format('Choose only one for "%s".', gname)
        else format('Choose up to %s for "%s".', gmax, gname) end;
    end if;

    kept := '[]'::jsonb;
    for o in select value from jsonb_array_elements(g -> 'options') loop
      if amounts then
        lvl := chosen ->> (o ->> 'id');
        if chosen ? (o ->> 'id') and lvl <> 'none' then
          price := (o ->> 'price_cents')::int
            + case when lvl = 'extra' then coalesce((o ->> 'extra_price_cents')::int, 0) else 0 end;
          kept := kept || jsonb_build_array(jsonb_build_object('option_id', o ->> 'id', 'level', lvl));
          out_lines := out_lines || jsonb_build_array(jsonb_build_object(
            'group_id', g ->> 'id', 'group', gname, 'option_id', o ->> 'id', 'option', o ->> 'name',
            'level', lvl, 'price_cents', price));
          upcharge := upcharge + price;
        elsif coalesce((o ->> 'is_default')::boolean, false) then
          -- Removed a default: the kitchen needs to see "No ketchup".
          kept := kept || jsonb_build_array(jsonb_build_object('option_id', o ->> 'id', 'level', 'none'));
          out_lines := out_lines || jsonb_build_array(jsonb_build_object(
            'group_id', g ->> 'id', 'group', gname, 'option_id', o ->> 'id', 'option', o ->> 'name',
            'level', 'none', 'price_cents', 0));
        end if;
      elsif chosen ? (o ->> 'id') then
        price := (o ->> 'price_cents')::int;
        kept := kept || jsonb_build_array(jsonb_build_object('option_id', o ->> 'id'));
        out_lines := out_lines || jsonb_build_array(jsonb_build_object(
          'group_id', g ->> 'id', 'group', gname, 'option_id', o ->> 'id', 'option', o ->> 'name',
          'level', null, 'price_cents', price));
        upcharge := upcharge + price;
      end if;
    end loop;
    out_groups := out_groups || jsonb_build_object(g ->> 'id', kept);
  end loop;

  result := jsonb_build_object('v', 1, 'groups', out_groups, 'lines', out_lines, 'upcharge_cents', upcharge);
  if is_v1 and jsonb_typeof(input -> 'note') = 'string' then
    note := public.menu_option_trim(input ->> 'note');
    if note <> '' then
      if not allow_note then
        raise exception using errcode = 'check_violation',
          message = 'This kitchen doesn''t take special instructions for this dish.';
      end if;
      if char_length(note) > 140 then
        raise exception using errcode = 'check_violation',
          message = 'Special instructions can be up to 140 characters.';
      end if;
      result := result || jsonb_build_object('note', note);
    end if;
  end if;
  return result;
end;
$$;

-- 0022's trigger, now with customizations: price = dish + upcharges.
create or replace function public.sync_cart_item_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  mi record;
  resolved jsonb;
begin
  select vendor_id, price_cents, option_groups, allow_special_instructions
    into mi from public.menu_items where id = new.menu_item_id;
  if mi is null then
    raise exception 'menu_item_id % does not exist', new.menu_item_id;
  end if;
  resolved := public.resolve_menu_customization(mi.option_groups, mi.allow_special_instructions, coalesce(new.customization, '{}'::jsonb));
  new.vendor_id := mi.vendor_id;
  new.customization := resolved;
  new.unit_price_cents := mi.price_cents + (resolved ->> 'upcharge_cents')::int;
  return new;
end;
$$;

-- Re-prices every line of a cart against the live menu (checkout runs this
-- first). Lines whose choices no longer work are left as they were and listed
-- with the reason. Invoker's rights: RLS keeps it to the caller's own cart.
create or replace function public.reprice_cart(p_cart_id uuid)
returns table (cart_item_id uuid, problem text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
begin
  for r in select ci.id from public.cart_items ci where ci.cart_id = p_cart_id loop
    begin
      update public.cart_items set quantity = quantity where id = r.id;
    exception when check_violation then
      cart_item_id := r.id;
      problem := sqlerrm;
      return next;
    end;
  end loop;
end;
$$;

revoke execute on function public.reprice_cart(uuid) from public, anon;
grant execute on function public.reprice_cart(uuid) to authenticated, service_role;
revoke execute on function public.menu_items_check_options() from public, anon, authenticated;
