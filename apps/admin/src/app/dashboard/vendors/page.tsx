import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/require-admin";
import { waitlistReason } from "@/lib/states";
import { StatusBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DISCORD_INVITE_AUDIT_ACTION } from "@/lib/discord";
import { DiscordInvite } from "./discord-invite";

const STATUS_TABS = ["pending_review", "waitlisted", "draft", "unpublished", "active", "suspended", "all"] as const;

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  const { status } = await searchParams;
  const activeTab: (typeof STATUS_TABS)[number] = STATUS_TABS.includes(status as (typeof STATUS_TABS)[number])
    ? (status as (typeof STATUS_TABS)[number])
    : "pending_review";

  let query = admin.service
    .from("vendors")
    .select("id, storefront_name, email, status, zip, state, created_at, vendor_types, regions(name), vendor_delivery_profiles(status), vendor_team_drivers(status)")
    .order("created_at", { ascending: false });
  if (activeTab !== "all") query = query.eq("status", activeTab);
  const { data: vendors } = await query;

  // Waitlist reason (HANDOFF §54 B step 6): state not open, or ZIP not served.
  const states = new Map<string, { name: string; is_open: boolean }>();
  if (activeTab === "waitlisted" || activeTab === "all") {
    const { data: stateRows } = await admin.service.from("states").select("code, name, is_open");
    for (const s of stateRows ?? []) states.set(s.code, { name: s.name, is_open: s.is_open });
  }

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

      <nav className="mb-6 flex flex-wrap gap-2 border-b border-border pb-3">
        {STATUS_TABS.map((tab) => (
          <Link
            key={tab}
            href={`/dashboard/vendors?status=${tab}`}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm",
              activeTab === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            )}
          >
            {tab.replace("_", " ")}
          </Link>
        ))}
      </nav>

      {activeTab === "waitlisted" && (
        <p className="mb-4 text-sm text-muted-foreground">
          These kitchens are in a state that isn&apos;t open, or in a ZIP no active region covers. Open the state on{" "}
          <Link href="/dashboard/states" className="underline">
            States
          </Link>, or add the ZIP to a region of that state (or{" "}
          <Link href="/dashboard/regions/new" className="underline">
            create a region
          </Link>{" "}
          with it), and they move to pending review automatically.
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
                    {vendor.zip ? `ZIP ${vendor.zip}` : "No address yet"}
                    {vendor.state ? `, ${vendor.state.trim().toUpperCase()}` : ""} · {vendor.regions?.name ?? "No region"}
                  </p>
                  {vendor.status === "waitlisted" && (
                    <p className="text-xs text-yellow-600 dark:text-yellow-400">Waitlisted: {waitlistReason(vendor, states)}</p>
                  )}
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
          <p className="text-muted-foreground">No vendors in this status.</p>
        )}
      </div>
    </main>
  );
}
