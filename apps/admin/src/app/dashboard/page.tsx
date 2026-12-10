import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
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

  // Counts of things waiting on an admin, shown on their cards.
  const toCheck = await reviewsToCheckFilter(admin.service);
  const [{ count: pendingVendors }, { count: flaggedReviews }] = await Promise.all([
    admin.service.from("vendors").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
    admin.service.from("reviews").select("id", { count: "exact", head: true }).or(toCheck),
  ]);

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
          attention: pendingVendors ? `${plural(pendingVendors, "kitchen", "kitchens")} waiting for review` : undefined,
        },
        { href: "/dashboard/customers", label: "Customers", description: "Search customers and their orders." },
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
        { href: "/dashboard/states", label: "States", description: "Open states, tax ID wording and delivery fee rules." },
        { href: "/dashboard/retail-delivery-fees", label: "Retail delivery fees", description: "State delivery fees added at checkout." },
      ],
    },
    {
      title: "Platform",
      links: [{ href: "/dashboard/settings", label: "Platform settings", description: "Default platform fee and free trial length." }],
    },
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
