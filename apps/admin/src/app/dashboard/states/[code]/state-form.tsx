"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RDF_RULES, US_TIME_ZONES } from "@/lib/states";

type State = {
  code: string;
  name: string;
  is_open: boolean;
  time_zone: string;
  tax_id_label: string;
  tax_id_pattern: string | null;
  tax_id_example: string | null;
  delivery_fee_taxed: boolean;
  rdf_cents: number;
  rdf_exempt_rule: string;
  rdf_min_order_cents: number;
  rdf_effective_from: string | null;
  admin_notes: string | null;
};

const input = "rounded-md border border-input bg-transparent px-3 py-1.5 text-sm";

export function StateForm({
  state,
  waitlistedCount,
  wouldRelease,
  placedCount,
}: {
  state: State;
  waitlistedCount: number;
  wouldRelease: number;
  placedCount: number;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(state.is_open);
  const [timeZone, setTimeZone] = useState(state.time_zone);
  const [taxIdLabel, setTaxIdLabel] = useState(state.tax_id_label);
  const [taxIdPattern, setTaxIdPattern] = useState(state.tax_id_pattern ?? "");
  const [taxIdExample, setTaxIdExample] = useState(state.tax_id_example ?? "");
  const [deliveryFeeTaxed, setDeliveryFeeTaxed] = useState(state.delivery_fee_taxed);
  const [rdf, setRdf] = useState(String(state.rdf_cents / 100));
  const [rdfRule, setRdfRule] = useState(state.rdf_exempt_rule);
  const [rdfMin, setRdfMin] = useState(String(state.rdf_min_order_cents / 100));
  const [rdfFrom, setRdfFrom] = useState(state.rdf_effective_from ?? "");
  const [notes, setNotes] = useState(state.admin_notes ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const zones: string[] = US_TIME_ZONES.includes(timeZone as (typeof US_TIME_ZONES)[number])
    ? [...US_TIME_ZONES]
    : [timeZone, ...US_TIME_ZONES];
  const opening = isOpen && !state.is_open;
  const closing = !isOpen && state.is_open;

  async function save() {
    setError(null);
    setMessage(null);
    const rdfCents = Math.round(Number(rdf) * 100);
    const rdfMinCents = Math.round(Number(rdfMin) * 100);
    if (!Number.isFinite(rdfCents) || rdfCents < 0 || !Number.isFinite(rdfMinCents) || rdfMinCents < 0) {
      return setError("Retail delivery fee amounts must be non-negative dollar amounts");
    }
    if (opening && !confirm(`Open ${state.name} to kitchens? ${wouldRelease} waitlisted kitchen(s) will go to pending review and be emailed.`)) {
      return;
    }
    setLoading(true);
    const res = await fetch(`/api/admin/states/${state.code}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        is_open: isOpen,
        time_zone: timeZone,
        tax_id_label: taxIdLabel,
        tax_id_pattern: taxIdPattern.trim() || null,
        tax_id_example: taxIdExample.trim() || null,
        delivery_fee_taxed: deliveryFeeTaxed,
        rdf_cents: rdfCents,
        rdf_exempt_rule: rdfRule,
        rdf_min_order_cents: rdfMinCents,
        rdf_effective_from: rdfFrom || null,
        admin_notes: notes.trim() || null,
      }),
    });
    const result = (await res.json()) as { ok?: boolean; error?: string; released?: number; emailsSent?: number; emailErrors?: string[] };
    setLoading(false);
    if (result.error) return setError(result.error);
    setMessage(
      result.released !== undefined
        ? `Saved. ${result.released} kitchen(s) moved to pending review; ${result.emailsSent ?? 0} emailed.` +
            (result.emailErrors?.length ? ` Email errors: ${result.emailErrors.join("; ")}` : "")
        : "Saved."
    );
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Open to kitchens</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} />
          {state.name} is open to kitchens
        </label>
        {opening && (
          <p className="text-sm text-muted-foreground">
            On save: {wouldRelease} of {waitlistedCount} waitlisted kitchen(s) are in a ZIP an active region here covers; they
            go to pending review and get an email. The rest stay waitlisted until a region covers their ZIP. Before
            opening, set the tax ID wording below and check the retail delivery fee.
          </p>
        )}
        {closing && (
          <p className="text-sm text-destructive">
            {placedCount > 0
              ? `${state.name} has ${placedCount} placed kitchen(s), so it can't be closed. Move or remove them first.`
              : `Closing: new kitchens here will be waitlisted. Drafts lose their region.`}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Time zone</h2>
        <p className="text-sm text-muted-foreground">Default for new regions in this state. Each region keeps its own.</p>
        <select className={`${input} w-80`} value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Cook&apos;s sales tax ID</h2>
        <p className="text-sm text-muted-foreground">
          Shown on the app&apos;s Payments &amp; Sales Tax screen and checked when a cook sets up sales tax.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          Label
          <input className={input} value={taxIdLabel} onChange={(e) => setTaxIdLabel(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Format (regular expression, checked after removing spaces and dashes; empty = anything)
          <input className={`${input} font-mono`} value={taxIdPattern} onChange={(e) => setTaxIdPattern(e.target.value)} placeholder="^\d{8}$" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Example
          <input className={input} value={taxIdExample} onChange={(e) => setTaxIdExample(e.target.value)} placeholder="1234-5678" />
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Delivery fee sales tax</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={deliveryFeeTaxed} onChange={(e) => setDeliveryFeeTaxed(e.target.checked)} />
          The tax advisor confirmed delivery fees are taxable in {state.name}
        </label>
        <p className="text-sm text-muted-foreground">
          Records the advisor&apos;s answer. Checkout doesn&apos;t tax delivery fees anywhere yet; that needs its own build.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Retail delivery fee</h2>
        <p className="text-sm text-muted-foreground">
          A flat state fee per delivery, added to Cotto&apos;s delivery charge and reported on{" "}
          <a href="/dashboard/retail-delivery-fees" className="underline">
            Retail delivery fees
          </a>
          . Off until a start date is set.
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm">
            Amount ($)
            <input className={`${input} w-28`} type="number" min="0" step="0.01" value={rdf} onChange={(e) => setRdf(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Minimum order ($)
            <input className={`${input} w-28`} type="number" min="0" step="0.01" value={rdfMin} onChange={(e) => setRdfMin(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Starts on
            <input className={input} type="date" value={rdfFrom} onChange={(e) => setRdfFrom(e.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          Exemption
          <select className={`${input} w-96`} value={rdfRule} onChange={(e) => setRdfRule(e.target.value)}>
            {RDF_RULES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Admin notes</h2>
        <p className="text-sm text-muted-foreground">
          Tax advisor answers and anything else for the team. Only admins see these; keep them here, not in the code.
        </p>
        <textarea className={`${input} min-h-32`} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </section>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {message && <p className="text-sm text-green-600 dark:text-green-400">{message}</p>}
      <div>
        <Button type="button" disabled={loading || (closing && placedCount > 0)} onClick={save}>
          {loading ? "Saving..." : "Save"}
        </Button>
      </div>
    </div>
  );
}
