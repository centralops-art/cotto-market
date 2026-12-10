import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/require-admin";
import { workItemsFor } from "@/lib/work-items";
import { waitlistReason } from "@/lib/states";
import { StatusBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DISCORD_INVITE_AUDIT_ACTION } from "@/lib/discord";
import { DiscordInvite } from "./discord-invite";
import { FilterBar, FilterField, filterInputClass, listHref } from "@/components/list-filters";
import { cityOptions, matchesCity, matchesSearch, normalizeQuery, param, placeLabel, toPlace } from "@/lib/list-search";

// "drivers" isn't a kitchen status: kitchens with a driver application waiting,
// whatever status the kitchen itself has.
const STATUS_TABS = ["pending_review", "drivers", "waitlisted", "draft", "unpublished", "active", "suspended", "all"] as const;

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; region?: string; state?: string; city?: string }>;
}) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  const params = await searchParams;
  const status = param(params.status);
  const activeTab: (typeof STATUS_TABS)[number] = STATUS_TABS.includes(status as (typeof STATUS_TABS)[number])
    ? (status as (typeof STATUS_TABS)[number])
    : "pending_review";
  // Search and filters (HANDOFF §58 group 2), applied in memory: the list is
  // small and phone numbers match by digits (lib/list-search.ts).
  const q = normalizeQuery(params.q);
  const regionFilter = param(params.region);
  const stateFilter = param(params.state).toUpperCase();
  const cityFilter = param(params.city);

  const [{ data: allVendors }, { data: regionRows }, { data: stateRows }] = await Promise.all([
    admin.service
      .rpc("admin_scoped_vendors", admin.view)
      .select(
        "id, storefront_name, email, phone, status, city, zip, state, region_id, created_at, vendor_types, regions(name), vendor_delivery_profiles(id, status), vendor_team_drivers(id, status)"
      )
      .order("created_at", { ascending: false }),
    admin.service.rpc("admin_scoped_regions", admin.view).select("id, name").order("name"),
    admin.service.from("states").select("code, name, is_open"),
  ]);

  // Waitlist reason (HANDOFF §54 B step 6): state not open, or ZIP not served.
  const states = new Map<string, { name: string; is_open: boolean }>();
  for (const s of stateRows ?? []) states.set(s.code, { name: s.name, is_open: s.is_open });

  const vendorState = (v: { state: string | null }) => v.state?.trim().toUpperCase() ?? "";
  const filtered = (allVendors ?? []).filter(
    (v) =>
      (!regionFilter || (regionFilter === "none" ? !v.region_id : v.region_id === regionFilter)) &&
      (!stateFilter || vendorState(v) === stateFilter) &&
      matchesCity(cityFilter, toPlace(v.city, v.state)) &&
      matchesSearch(q, { text: [v.storefront_name, v.email, v.zip, v.city], phones: [v.phone] })
  );
  const pendingDriverIds = (v: (typeof filtered)[number]) => [
    ...(v.vendor_delivery_profiles?.status === "delivery_pending_review" ? [v.vendor_delivery_profiles.id] : []),
    ...v.vendor_team_drivers.filter((d) => d.status === "pending_review").map((d) => d.id),
  ];
  const inTab = (v: (typeof filtered)[number], tab: (typeof STATUS_TABS)[number]) =>
    tab === "all" || (tab === "drivers" ? pendingDriverIds(v).length > 0 : v.status === tab);
  const tabCount = (tab: (typeof STATUS_TABS)[number]) => filtered.filter((v) => inTab(v, tab)).length;
  const vendors = filtered.filter((v) => inTab(v, activeTab));

  // Who has claimed the applications shown.
  const driverIds = vendors.flatMap(pendingDriverIds);
  const [kitchenClaims, driverClaims, familyClaims] = await Promise.all([
    workItemsFor(admin, "vendor_application", vendors.filter((v) => v.status === "pending_review").map((v) => v.id)),
    workItemsFor(admin, "driver_application", driverIds),
    workItemsFor(admin, "family_driver_application", driverIds),
  ]);
  const claimLabels = (v: (typeof filtered)[number]) => {
    const label = (what: string, claim: { mine: boolean; holder: string } | null | undefined) =>
      `${what}: ${claim ? (claim.mine ? "claimed by you" : `claimed by ${claim.holder}`) : "not claimed yet"}`;
    return [
      ...(v.status === "pending_review" ? [label("Kitchen application", kitchenClaims.claims.get(v.id))] : []),
      ...pendingDriverIds(v).map((id) => label("Driver application", driverClaims.claims.get(id) ?? familyClaims.claims.get(id))),
    ];
  };
  const filtering = !!(q || regionFilter || stateFilter || cityFilter);
  // States with at least one kitchen, for the State filter.
  const vendorStates = Array.from(new Set((allVendors ?? []).map(vendorState).filter(Boolean))).sort();
  // Kitchen cities for the City filter, only the chosen state's when one is set.
  const vendorCities = cityOptions(
    (allVendors ?? []).map((v) => toPlace(v.city, v.state)),
    stateFilter
  );

  // Latest Discord invite per vendor (rows come newest-first, so the first one
  // seen for each vendor wins).
  const inviteSentAt = new Map<string, string>();
  if (vendors?.length) {
    const { data: invites } = await admin.service
      .from("audit_log")
      .select("target_id, created_at")
      .eq("action", DISCORD_INVITE_AUDIT_ACTION)
      .in("target_id", vendors.map((v) => v.id))
      .order("created_at", { ascending: false });
    for (const row of invites ?? []) {
      if (row.target_id && !inviteSentAt.has(row.target_id)) inviteSentAt.set(row.target_id, row.created_at);
    }
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to dashboard
      </Link>
      <h1 className="mb-6 mt-4 text-2xl font-bold">Vendors</h1>

      <FilterBar
        action="/dashboard/vendors"
        clearHref={listHref("/dashboard/vendors", { status: activeTab })}
        active={filtering}
      >
        <input type="hidden" name="status" value={activeTab} />
        <FilterField label="Search">
          <input
            type="search"
            name="q"
            defaultValue={param(params.q)}
            placeholder="Name, email, phone, city or ZIP"
            className={`${filterInputClass} w-64`}
          />
        </FilterField>
        <FilterField label="Region">
          <select name="region" defaultValue={regionFilter} className={filterInputClass}>
            <option value="">All regions</option>
            {(regionRows ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
            {admin.me.level === "global" && <option value="none">No region</option>}
          </select>
        </FilterField>
        <FilterField label="State">
          <select name="state" defaultValue={stateFilter} className={filterInputClass}>
            <option value="">All states</option>
            {vendorStates.map((code) => (
              <option key={code} value={code}>
                {states.get(code)?.name ?? code}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="City">
          <select name="city" defaultValue={cityFilter} className={filterInputClass}>
            <option value="">All cities</option>
            {/* Keep a chosen city listed even when the State filter hides it. */}
            {cityFilter && !vendorCities.some((c) => c.toLowerCase() === cityFilter.toLowerCase()) && (
              <option value={cityFilter}>{cityFilter}</option>
            )}
            {vendorCities.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </FilterField>
      </FilterBar>

      <nav className="mb-6 flex flex-wrap gap-2 border-b border-border pb-3">
        {STATUS_TABS.map((tab) => (
          <Link
            key={tab}
            href={listHref("/dashboard/vendors", { status: tab, q: param(params.q), region: regionFilter, state: stateFilter, city: cityFilter })}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm",
              activeTab === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            )}
          >
            {tab === "drivers" ? "drivers to review" : tab.replace("_", " ")}
            {filtering && <span className="ml-1 opacity-70">({tabCount(tab)})</span>}
          </Link>
        ))}
      </nav>

      {activeTab === "waitlisted" && (
        <p className="mb-4 text-sm text-muted-foreground">
          These kitchens are in a state that isn&apos;t open, or in a ZIP no active region covers.{" "}
          {admin.me.level === "global" ? (
            <>
              Open the state on{" "}
              <Link href="/dashboard/states" className="underline">
                States
              </Link>, or add the ZIP to a region of that state (or{" "}
              <Link href="/dashboard/regions/new" className="underline">
                create a region
              </Link>{" "}
              with it), and they move to pending review automatically.
            </>
          ) : (
            "They move to pending review automatically once that changes."
          )}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {vendors?.length ? (
          vendors.map((vendor) => (
            // Phones: name + badges on top, Discord buttons on their own line
            // below. From sm up: one row.
            <div
              key={vendor.id}
              className="flex flex-col gap-3 rounded-lg border border-border p-4 hover:bg-muted sm:flex-row sm:items-center sm:gap-4"
            >
              <Link
                href={`/dashboard/vendors/${vendor.id}`}
                className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-medium">{vendor.storefront_name}</p>
                  <p className="text-sm text-muted-foreground">{vendor.vendor_types?.join(", ") || "No type set"}</p>
                  <p className="text-xs text-muted-foreground">
                    {vendorPlaceText(vendor)} · {vendor.regions?.name ?? "No region"}
                  </p>
                  {vendor.status === "waitlisted" && (
                    <p className="text-xs text-yellow-600 dark:text-yellow-400">Waitlisted: {waitlistReason(vendor, states)}</p>
                  )}
                  {claimLabels(vendor).map((text, i) => (
                    <p key={i} className="text-xs text-muted-foreground">
                      {text}
                    </p>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={vendor.status} />
                  {vendor.vendor_delivery_profiles?.status && vendor.vendor_delivery_profiles.status !== "not_started" && (
                    <StatusBadge status={vendor.vendor_delivery_profiles.status} />
                  )}
                  {vendor.vendor_team_drivers?.some((d) => d.status === "pending_review") && (
                    <span className="inline-flex items-center rounded-full bg-yellow-500/15 px-2.5 py-0.5 text-xs font-medium text-yellow-600 dark:text-yellow-400">
                      family driver to review
                    </span>
                  )}
                </div>
              </Link>
              <DiscordInvite
                vendorId={vendor.id}
                hasEmail={!!vendor.email}
                lastSentAt={inviteSentAt.get(vendor.id) ?? null}
                compact
              />
            </div>
          ))
        ) : (
          <p className="text-muted-foreground">
            {filtering ? "No vendors match this search in this status." : "No vendors in this status."}
          </p>
        )}
      </div>
    </main>
  );
}

/** "Evanston, IL 60201" on a kitchen's row; "ZIP 60201" or "No address yet" when parts are missing. */
function vendorPlaceText(v: { city: string | null; state: string | null; zip: string | null }): string {
  const place = toPlace(v.city, v.state);
  const zip = v.zip?.trim();
  if (place) return zip ? `${placeLabel(place)} ${zip}` : placeLabel(place);
  return zip ? `ZIP ${zip}` : "No address yet";
}
