import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/require-admin";
import { StatusBadge } from "@/components/ui/badge";
import { FilterBar, FilterField, filterInputClass, listHref } from "@/components/list-filters";
import {
  ORDER_COUNT_FILTERS,
  PLACED_ORDER_STATUSES,
  cityOptions,
  matchesCity,
  matchesOrderCount,
  matchesSearch,
  normalizeQuery,
  param,
  parseDateParam,
  placeLabel,
  toPlace,
  type Place,
} from "@/lib/list-search";
import type { StoredDeliveryAddress } from "@cotto/shared";

const STATUS_FILTERS = ["", "active", "suspended", "deleted"] as const;

// Signup dates are compared as calendar dates in Central Ops' own time zone
// (the admin team works in Chicago), not per kitchen.
const OPS_TIME_ZONE = "America/Chicago";
const dateInOpsZone = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: OPS_TIME_ZONE }).format(new Date(iso));

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; from?: string; to?: string; orders?: string; state?: string; city?: string }>;
}) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  // Search and filters (HANDOFF §58 group 2), applied in memory: emails live
  // in auth.users and phone numbers match by digits (lib/list-search.ts).
  const params = await searchParams;
  const q = normalizeQuery(params.q);
  const statusFilter = STATUS_FILTERS.find((s) => s === param(params.status)) ?? "";
  const from = parseDateParam(params.from);
  const to = parseDateParam(params.to);
  const ordersFilter = ORDER_COUNT_FILTERS.find((o) => o.value === param(params.orders))?.value ?? "";
  const stateFilter = param(params.state).trim().toUpperCase();
  const cityFilter = param(params.city);

  const [{ data: profiles }, { data: usersPage }, { data: orders }, { data: deliveries }, { data: stateRows }] =
    await Promise.all([
    admin.service
      .rpc("admin_scoped_profiles", admin.view)
      .select("id, full_name, username, phone, role, status, created_at")
      .order("created_at", { ascending: false }),
    // No bulk email column on profiles (email lives on auth.users) -- one
    // listUsers call covers the whole page instead of N getUserById calls,
    // same identity source the order-detail page already reads from.
    admin.service.auth.admin.listUsers({ perPage: 1000 }),
    // Placed orders only (money moved), the same statuses the KPIs count.
    admin.service.rpc("admin_scoped_orders", admin.view).select("customer_profile_id").in("status", [...PLACED_ORDER_STATUSES]),
    // Customers have no saved home address: their city and state come from
    // the delivery address of their latest placed delivery order. Newest
    // first, so the first row seen per customer wins.
    admin.service
      .rpc("admin_scoped_suborders", admin.view)
      .select("delivery_address, created_at, orders!inner(customer_profile_id, status)")
      .eq("fulfillment", "delivery")
      .not("delivery_address", "is", null)
      .in("orders.status", [...PLACED_ORDER_STATUSES])
      .order("created_at", { ascending: false }),
    admin.service.from("states").select("code, name"),
  ]);
  const emailById = new Map((usersPage?.users ?? []).map((u) => [u.id, u.email]));
  const orderCount = new Map<string, number>();
  for (const o of orders ?? []) orderCount.set(o.customer_profile_id, (orderCount.get(o.customer_profile_id) ?? 0) + 1);
  const placeById = new Map<string, Place>();
  for (const d of deliveries ?? []) {
    const customerId = d.orders?.customer_profile_id;
    if (!customerId || placeById.has(customerId)) continue;
    const addr = (d.delivery_address ?? {}) as StoredDeliveryAddress;
    const place = toPlace(addr.city, addr.state);
    if (place) placeById.set(customerId, place);
  }
  const stateName = new Map((stateRows ?? []).map((s) => [s.code, s.name]));
  const customerStates = Array.from(new Set(Array.from(placeById.values(), (p) => p.state).filter(Boolean))).sort();
  const customerCities = cityOptions(Array.from(placeById.values()), stateFilter);

  const filtered = (profiles ?? []).filter((p) => {
    const joined = dateInOpsZone(p.created_at);
    const place = placeById.get(p.id) ?? null;
    return (
      (!statusFilter || p.status === statusFilter) &&
      (!from || joined >= from) &&
      (!to || joined <= to) &&
      matchesOrderCount(ordersFilter, orderCount.get(p.id) ?? 0) &&
      (!stateFilter || place?.state === stateFilter) &&
      matchesCity(cityFilter, place) &&
      matchesSearch(q, {
        text: [p.full_name, p.username, emailById.get(p.id), place && placeLabel(place)],
        phones: [p.phone],
      })
    );
  });
  const filtering = !!(q || statusFilter || from || to || ordersFilter || stateFilter || cityFilter);

  return (
    <main className="mx-auto max-w-4xl p-8">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to dashboard
      </Link>
      <h1 className="mb-6 mt-4 text-2xl font-bold">Customers</h1>

      <FilterBar action="/dashboard/customers" clearHref={listHref("/dashboard/customers", {})} active={filtering}>
        <FilterField label="Search">
          <input
            type="search"
            name="q"
            defaultValue={param(params.q)}
            placeholder="Name, email, phone or city"
            className={`${filterInputClass} w-56`}
          />
        </FilterField>
        <FilterField label="Status">
          <select name="status" defaultValue={statusFilter} className={filterInputClass}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deleted">Deleted</option>
          </select>
        </FilterField>
        <FilterField label="Joined from">
          <input type="date" name="from" defaultValue={from ?? ""} className={filterInputClass} />
        </FilterField>
        <FilterField label="Joined to">
          <input type="date" name="to" defaultValue={to ?? ""} className={filterInputClass} />
        </FilterField>
        <FilterField label="Orders">
          <select name="orders" defaultValue={ordersFilter} className={filterInputClass}>
            {ORDER_COUNT_FILTERS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="State">
          <select name="state" defaultValue={stateFilter} className={filterInputClass}>
            <option value="">All states</option>
            {stateFilter && !customerStates.includes(stateFilter) && <option value={stateFilter}>{stateFilter}</option>}
            {customerStates.map((code) => (
              <option key={code} value={code}>
                {stateName.get(code) ?? code}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="City">
          <select name="city" defaultValue={cityFilter} className={filterInputClass}>
            <option value="">All cities</option>
            {/* Keep a chosen city listed even when the State filter hides it. */}
            {cityFilter && !customerCities.some((c) => c.toLowerCase() === cityFilter.toLowerCase()) && (
              <option value={cityFilter}>{cityFilter}</option>
            )}
            {customerCities.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </FilterField>
      </FilterBar>
      <p className="mb-3 text-xs text-muted-foreground">
        City and state come from each customer&apos;s latest delivery order. Customers who only picked up, or
        haven&apos;t ordered, have none.
        {admin.me.level !== "global" && " You see people who ordered from a kitchen in your area, and the kitchens' owners."}
      </p>

      <p className="mb-3 text-sm text-muted-foreground">
        {filtering ? `${filtered.length} of ${profiles?.length ?? 0} accounts` : `${profiles?.length ?? 0} accounts`}
      </p>

      <div className="flex flex-col gap-2">
        {filtered.length ? (
          filtered.map((profile) => {
            const count = orderCount.get(profile.id) ?? 0;
            const place = placeById.get(profile.id);
            return (
              <Link
                key={profile.id}
                href={`/dashboard/customers/${profile.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-4 hover:bg-muted"
              >
                <div className="min-w-0">
                  <p className="font-medium">{profile.full_name || "(no name set)"}</p>
                  <p className="text-sm text-muted-foreground">{emailById.get(profile.id) ?? "--"}</p>
                  <p className="text-xs text-muted-foreground">
                    {place ? placeLabel(place) : "No delivery address yet"} · Joined {dateInOpsZone(profile.created_at)} · {count} {count === 1 ? "order" : "orders"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{profile.role}</span>
                  <StatusBadge status={profile.status} />
                </div>
              </Link>
            );
          })
        ) : (
          <p className="text-muted-foreground">{filtering ? "No accounts match this search." : "No customers yet."}</p>
        )}
      </div>
    </main>
  );
}
