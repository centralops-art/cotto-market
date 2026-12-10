import Link from "next/link";
import { redirect } from "next/navigation";
import { requireGlobalAdmin } from "@/lib/require-admin";
import { cn } from "@/lib/utils";

// State retail delivery fees (HANDOFF.md §54 B step 4): what Cotto collected
// on deliveries, by state and month, for remittance. A fee counts once its
// delivery charge is captured; a fee refunded because the delivery never
// happened is subtracted. Months are in each state's own time zone.

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtMonth(ymd: string): string {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

const RULE_TEXT: Record<string, string> = {
  none: "every delivery",
  food: "food deliveries exempt",
  all_items_exempt: "exempt when every item is tax exempt",
};

export default async function RetailDeliveryFeesPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const admin = await requireGlobalAdmin();
  if (!admin) redirect("/dashboard");

  const thisYear = new Date().getUTCFullYear();
  const years = [thisYear, thisYear - 1];
  const { year: yearParam } = await searchParams;
  const year = years.includes(Number(yearParam)) ? Number(yearParam) : thisYear;

  const [{ data: rows, error }, { data: states }] = await Promise.all([
    admin.service.rpc("admin_retail_delivery_fee_report", { p_from: `${year}-01-01`, p_to: `${year}-12-31` }),
    admin.service
      .from("states")
      .select("code, name, is_open, rdf_cents, rdf_exempt_rule, rdf_min_order_cents, rdf_effective_from")
      .gt("rdf_cents", 0)
      .order("name"),
  ]);

  const totals = (rows ?? []).reduce(
    (t, r) => ({ collected: t.collected + Number(r.collected_cents), refunded: t.refunded + Number(r.refunded_cents), net: t.net + Number(r.net_cents) }),
    { collected: 0, refunded: 0, net: 0 }
  );

  return (
    <main className="mx-auto max-w-4xl p-8">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to dashboard
      </Link>

      <div className="mb-2 mt-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Retail delivery fees</h1>
        <nav className="flex gap-2">
          {years.map((y) => (
            <Link
              key={y}
              href={`/dashboard/retail-delivery-fees?year=${y}`}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm",
                year === y ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              )}
            >
              {y}
            </Link>
          ))}
        </nav>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        State fees Cotto collected on its delivery charge, by the delivery address&apos;s state and the month the charge was
        captured. Net is what to remit.
      </p>

      {error ? (
        <p className="text-sm text-destructive">Couldn&apos;t load the report: {error.message}</p>
      ) : rows && rows.length > 0 ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-2">Month</th>
              <th className="py-2">State</th>
              <th className="py-2 text-right">Deliveries</th>
              <th className="py-2 text-right">Collected</th>
              <th className="py-2 text-right">Refunded</th>
              <th className="py-2 text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.month}-${r.state}`} className="border-b border-border">
                <td className="py-2">{fmtMonth(r.month)}</td>
                <td className="py-2">{r.state_name}</td>
                <td className="py-2 text-right">{Number(r.deliveries)}</td>
                <td className="py-2 text-right">{fmtUsd(Number(r.collected_cents))}</td>
                <td className="py-2 text-right">{fmtUsd(Number(r.refunded_cents))}</td>
                <td className="py-2 text-right font-medium">{fmtUsd(Number(r.net_cents))}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="py-2" colSpan={3}>
                {year} total
              </td>
              <td className="py-2 text-right">{fmtUsd(totals.collected)}</td>
              <td className="py-2 text-right">{fmtUsd(totals.refunded)}</td>
              <td className="py-2 text-right">{fmtUsd(totals.net)}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">No retail delivery fees collected in {year}.</p>
      )}

      <h2 className="mb-3 mt-10 text-lg font-semibold">States with a retail delivery fee</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        A fee is charged only from its start date. With no start date it is off.
      </p>
      <div className="flex flex-col gap-2">
        {(states ?? []).map((s) => (
          <div key={s.code} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
            <span className="font-medium">
              {s.name}
              {!s.is_open && <span className="ml-2 text-xs text-muted-foreground">(not open)</span>}
            </span>
            <span>{fmtUsd(s.rdf_cents)} per delivery</span>
            <span className="text-muted-foreground">
              {RULE_TEXT[s.rdf_exempt_rule] ?? s.rdf_exempt_rule}
              {s.rdf_min_order_cents > 0 ? `, orders of ${fmtUsd(s.rdf_min_order_cents)}+` : ""}
            </span>
            <span className={s.rdf_effective_from ? "" : "text-muted-foreground"}>
              {s.rdf_effective_from ? `from ${s.rdf_effective_from}` : "off (no start date)"}
            </span>
          </div>
        ))}
      </div>
    </main>
  );
}
