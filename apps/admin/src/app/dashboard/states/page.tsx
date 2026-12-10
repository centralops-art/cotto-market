import Link from "next/link";
import { redirect } from "next/navigation";
import { requireGlobalAdmin } from "@/lib/require-admin";

// States (HANDOFF.md §54 B, step 6): which states are open to kitchens, and
// each state's tax ID wording, delivery fee tax and retail delivery fee.

export default async function StatesPage() {
  const admin = await requireGlobalAdmin();
  if (!admin) redirect("/dashboard");

  const [{ data: states }, { data: regions }, { data: waitlisted }] = await Promise.all([
    admin.service.from("states").select("code, name, is_open, time_zone, rdf_cents, rdf_effective_from").order("name"),
    admin.service.from("regions").select("state, is_active"),
    admin.service.from("vendors").select("state").eq("status", "waitlisted").is("deleted_at", null),
  ]);

  const regionCount = new Map<string, number>();
  for (const r of regions ?? []) if (r.is_active) regionCount.set(r.state, (regionCount.get(r.state) ?? 0) + 1);
  const waitCount = new Map<string, number>();
  for (const v of waitlisted ?? []) {
    const code = (v.state ?? "").trim().toUpperCase();
    waitCount.set(code, (waitCount.get(code) ?? 0) + 1);
  }

  // Open states first, then states with waitlisted kitchens, then the rest.
  const sorted = [...(states ?? [])].sort(
    (a, b) =>
      Number(b.is_open) - Number(a.is_open) ||
      (waitCount.get(b.code) ?? 0) - (waitCount.get(a.code) ?? 0) ||
      a.name.localeCompare(b.name)
  );

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to dashboard
      </Link>
      <h1 className="mb-2 mt-4 text-2xl font-bold">States</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Kitchens in a state that isn&apos;t open are waitlisted. Opening a state moves its waitlisted kitchens in active
        regions to pending review and emails them. A kitchen also needs a region in its state that covers its ZIP.
      </p>

      <div className="flex flex-col gap-2">
        {sorted.map((s) => {
          const regionsHere = regionCount.get(s.code) ?? 0;
          const waiting = waitCount.get(s.code) ?? 0;
          return (
            <Link
              key={s.code}
              href={`/dashboard/states/${s.code}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm hover:bg-muted"
            >
              <span className="min-w-40 font-medium">
                {s.name} <span className="text-muted-foreground">{s.code}</span>
              </span>
              <span className="text-muted-foreground">
                {regionsHere} active region{regionsHere === 1 ? "" : "s"}
                {waiting > 0 ? ` · ${waiting} waitlisted` : ""}
                {s.rdf_cents > 0 ? ` · RDF ${s.rdf_effective_from ? "on" : "off"}` : ""}
              </span>
              <span
                className={
                  s.is_open
                    ? "rounded-full bg-green-500/15 px-2.5 py-0.5 text-xs font-medium text-green-600 dark:text-green-400"
                    : "rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
                }
              >
                {s.is_open ? "Open" : "Not open"}
              </span>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
