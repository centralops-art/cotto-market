import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { canManageAdmins } from "@/lib/admin-access";
import { reviewsToCheckFilter } from "@/lib/flagged-reviews";
import { requireAdmin } from "@/lib/require-admin";
import { SignOutButton } from "./sign-out-button";

type NavLink = { href: string; label: string; description: string; attention?: string };
type NavGroup = { title: string; links: NavLink[] };

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export default async function DashboardPage() {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  // Counts of things waiting on an admin, shown on their cards, for the area
  // this admin manages (or the Global Admin's "Show" filter).
  const toCheck = await reviewsToCheckFilter(admin.service);
  const [{ count: pendingVendors }, { data: driverRows }, { count: flaggedReviews }, { data: workRows }] = await Promise.all([
    admin.service.rpc("admin_scoped_vendors", admin.view, { count: "exact" }).select("id").eq("status", "pending_review").limit(1),
    admin.service.rpc("admin_scoped_vendors", admin.view).select("vendor_delivery_profiles(status), vendor_team_drivers(status)"),
    admin.service.rpc("admin_scoped_reviews", admin.view, { count: "exact" }).select("id").or(toCheck).limit(1),
    // Filtered to one admin: what they have open, and decided lately.
    admin.view.p_admin_id !== admin.me.id
      ? admin.service
          .from("admin_work_items")
          .select("claimed_by, resolved_by, resolved_at")
          .or(`claimed_by.eq.${admin.view.p_admin_id},resolved_by.eq.${admin.view.p_admin_id}`)
          .or(`resolved_at.is.null,resolved_at.gte.${new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()}`)
      : Promise.resolve({ data: null }),
  ]);
  const pendingDrivers = (driverRows ?? []).reduce(
    (n, v) =>
      n +
      (v.vendor_delivery_profiles?.status === "delivery_pending_review" ? 1 : 0) +
      v.vendor_team_drivers.filter((d) => d.status === "pending_review").length,
    0
  );
  const waiting = [
    ...(pendingVendors ? [plural(pendingVendors, "kitchen", "kitchens")] : []),
    ...(pendingDrivers ? [plural(pendingDrivers, "driver", "drivers")] : []),
  ];
  const openClaims = workRows?.filter((w) => !w.resolved_at).length ?? 0;
  const decided = workRows?.filter((w) => w.resolved_at && w.resolved_by === admin.view.p_admin_id).length ?? 0;
  // Previewing one admin ("Show" filter): only the sections they can open.
  const shown = admin.viewedAdmin ?? admin.me;
  const isGlobal = shown.level === "global";

  const groups: NavGroup[] = [
    {
      title: "Overview",
      links: [{ href: "/dashboard/kpis", label: "KPIs", description: "Sales, fees, orders and delivery performance." }],
    },
    {
      title: "People",
      links: [
        {
          href: "/dashboard/vendors",
          label: "Vendors",
          description: "Review applications, kitchens and drivers.",
          attention: waiting.length ? `${waiting.join(" and ")} waiting for review` : undefined,
        },
        { href: "/dashboard/customers", label: "Customers", description: "Search customers and their orders." },
        ...(canManageAdmins(shown)
          ? [
              {
                href: "/dashboard/admins",
                label: "Admins",
                description: isGlobal ? "Who can sign in here, and what they manage." : "Local admins and their ZIP codes.",
              },
            ]
          : []),
      ],
    },
    {
      title: "Orders & quality",
      links: [
        { href: "/dashboard/orders", label: "Orders", description: "Order details, delivery status and refunds." },
        {
          href: "/dashboard/reviews",
          label: "Flagged reviews",
          description: "Reviews reported for a closer look.",
          attention: flaggedReviews ? `${plural(flaggedReviews, "review", "reviews")} flagged` : undefined,
        },
      ],
    },
    {
      title: "Coverage & fees",
      links: [
        { href: "/dashboard/regions", label: "Region settings", description: "Regions, ZIPs, delivery radius and dispatch." },
        ...(isGlobal
          ? [
              { href: "/dashboard/states", label: "States", description: "Open states, tax ID wording and delivery fee rules." },
              { href: "/dashboard/retail-delivery-fees", label: "Retail delivery fees", description: "State delivery fees added at checkout." },
            ]
          : []),
      ],
    },
    ...(isGlobal
      ? [
          {
            title: "Platform",
            links: [{ href: "/dashboard/settings", label: "Platform settings", description: "Default platform fee and free trial length." }],
          },
        ]
      : []),
  ];

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <Image src="/cotto-logo.png" alt="Cotto" width={96} height={79} priority />
            <div>
              <h1 className="text-2xl font-bold">Central Ops</h1>
              <p className="text-sm text-muted-foreground">Signed in as {admin.user.email}</p>
            </div>
          </div>
          <SignOutButton />
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        {workRows && (
          <p className="text-sm text-muted-foreground">
            {admin.viewedAdmin?.full_name} has {plural(openClaims, "open claim", "open claims")} and decided {plural(decided, "review or application", "reviews and applications")} in
            the last 30 days.
          </p>
        )}
        {groups.map((group) => (
          <section key={group.title} aria-labelledby={`group-${group.title}`}>
            <h2
              id={`group-${group.title}`}
              className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {group.title}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="block rounded-lg border border-border p-4 transition-colors hover:border-foreground/40 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="font-semibold">{link.label}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{link.description}</p>
                  {link.attention && (
                    <p className="mt-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      {link.attention}
                    </p>
                  )}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
