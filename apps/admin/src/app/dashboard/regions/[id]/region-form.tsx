"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { US_TIME_ZONES } from "@/lib/states";

type Region = {
  id: string;
  name: string;
  state: string;
  time_zone: string;
  dispatch_contact_name: string | null;
  dispatch_emails: string[];
  dispatch_phone: string | null;
  base_delivery_fee_cents: number;
  per_mile_fee_cents: number;
  free_delivery_miles: number;
  delivery_payout_split_pct: number;
  stop_fee_cents: number;
  max_bundle_route_miles: number;
  claim_window_t1_minutes: number;
  claim_window_t2_minutes: number;
  claim_window_t3_minutes: number;
  delivery_conflict_rule: "soft_warning" | "hard_block";
};

export type StateOption = { code: string; name: string; time_zone: string };

export function RegionForm({
  region,
  states,
  vendorCount,
  readOnly = false,
}: {
  region: Region;
  states: StateOption[];
  vendorCount: number;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(region.name);
  const [stateCode, setStateCode] = useState(region.state);
  const [timeZone, setTimeZone] = useState(region.time_zone);
  const [contactName, setContactName] = useState(region.dispatch_contact_name ?? "");
  const [contactPhone, setContactPhone] = useState(region.dispatch_phone ?? "");
  const [emails, setEmails] = useState<string[]>(region.dispatch_emails);
  const [newEmail, setNewEmail] = useState("");
  const [baseFee, setBaseFee] = useState(String(region.base_delivery_fee_cents / 100));
  const [perMileFee, setPerMileFee] = useState(String(region.per_mile_fee_cents / 100));
  const [freeMiles, setFreeMiles] = useState(String(region.free_delivery_miles));
  const [payoutSplit, setPayoutSplit] = useState(String(region.delivery_payout_split_pct));
  const [stopFee, setStopFee] = useState(String(region.stop_fee_cents / 100));
  const [maxRouteMiles, setMaxRouteMiles] = useState(String(region.max_bundle_route_miles));
  const [t1, setT1] = useState(String(region.claim_window_t1_minutes));
  const [t2, setT2] = useState(String(region.claim_window_t2_minutes));
  const [t3, setT3] = useState(String(region.claim_window_t3_minutes));
  const [conflictRule, setConflictRule] = useState(region.delivery_conflict_rule);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function addEmail() {
    const trimmed = newEmail.trim();
    if (!trimmed) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return setError(`"${trimmed}" doesn't look like a valid email`);
    if (emails.includes(trimmed)) return setError(`"${trimmed}" is already in the list`);
    setError(null);
    setEmails([...emails, trimmed]);
    setNewEmail("");
  }

  function removeEmail(email: string) {
    setEmails(emails.filter((e) => e !== email));
  }

  async function save() {
    setError(null);
    setSaved(false);

    const t1n = Number(t1);
    const t2n = Number(t2);
    const t3n = Number(t3);
    if (!(t1n < t2n && t2n < t3n)) {
      return setError("Claim windows must increase in order: T1 < T2 < T3");
    }
    const payoutSplitN = Number(payoutSplit);
    if (Number.isNaN(payoutSplitN) || payoutSplitN < 0 || payoutSplitN > 100) {
      return setError("Driver payout split must be between 0 and 100");
    }
    const baseFeeCents = Math.round(Number(baseFee) * 100);
    const perMileFeeCents = Math.round(Number(perMileFee) * 100);
    if (Number.isNaN(baseFeeCents) || baseFeeCents < 0 || Number.isNaN(perMileFeeCents) || perMileFeeCents < 0) {
      return setError("Delivery fees must be non-negative dollar amounts");
    }
    const freeMilesN = Number(freeMiles);
    if (Number.isNaN(freeMilesN) || freeMilesN < 0) {
      return setError("Free delivery miles must be a non-negative number");
    }
    const stopFeeCents = Math.round(Number(stopFee) * 100);
    if (stopFee.trim() === "" || Number.isNaN(stopFeeCents) || stopFeeCents < 0) {
      return setError("Stop fee must be a non-negative dollar amount");
    }
    const maxRouteMilesN = Number(maxRouteMiles);
    if (maxRouteMiles.trim() === "" || Number.isNaN(maxRouteMilesN) || maxRouteMilesN <= 0) {
      return setError("Max bundle route must be more than 0 miles");
    }

    if (name.trim().length < 2) return setError("Give the region a name");

    setLoading(true);
    const res = await fetch(`/api/admin/regions/${region.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        dispatch_contact_name: contactName.trim() || null,
        dispatch_phone: contactPhone.trim() || null,
        dispatch_emails: emails,
        base_delivery_fee_cents: baseFeeCents,
        per_mile_fee_cents: perMileFeeCents,
        free_delivery_miles: freeMilesN,
        delivery_payout_split_pct: payoutSplitN,
        stop_fee_cents: stopFeeCents,
        max_bundle_route_miles: maxRouteMilesN,
        claim_window_t1_minutes: t1n,
        claim_window_t2_minutes: t2n,
        claim_window_t3_minutes: t3n,
        delivery_conflict_rule: conflictRule,
        state: stateCode,
        time_zone: timeZone,
      }),
    });
    const result = await res.json();
    setLoading(false);
    if (result.error) return setError(result.error);
    setSaved(true);
    router.refresh();
  }

  return (
    // A disabled fieldset turns off every field and button inside it.
    <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {saved && <p className="text-sm text-green-600 dark:text-green-400">Saved.</p>}

      <section>
        <h2 className="mb-2 text-lg font-semibold">Name</h2>
        <label className="flex flex-col gap-1 text-sm">
          Region name
          <input
            className="rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
          />
        </label>
        <p className="mt-1 text-xs text-muted-foreground">
          Shown in the admin and in emails to kitchens. Renaming doesn&apos;t move any ZIPs or kitchens.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">State and time zone</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Kitchens are placed here only if their address is in this state and the state is open. Kitchen hours, pickup
          and delivery times use this time zone.
          {vendorCount > 0 ? " The state can't change while the region has kitchens." : ""}
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm">
            State
            <select
              className="w-56 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={stateCode}
              disabled={vendorCount > 0}
              onChange={(e) => {
                setStateCode(e.target.value);
                const next = states.find((s) => s.code === e.target.value);
                if (next) setTimeZone(next.time_zone);
              }}
            >
              {states.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Time zone
            <select
              className="w-72 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
            >
              {(US_TIME_ZONES.includes(timeZone as (typeof US_TIME_ZONES)[number]) ? [...US_TIME_ZONES] : [timeZone, ...US_TIME_ZONES]).map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Dispatch contact</h2>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Contact name
            <input
              className="rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Contact phone
            <input
              className="rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </label>
          <div>
            <p className="mb-1 text-sm">Dispatch alert emails</p>
            <div className="flex flex-col gap-1">
              {emails.map((email) => (
                <div key={email} className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-sm">
                  <span>{email}</span>
                  {!readOnly && (
                    <button type="button" onClick={() => removeEmail(email)} className="text-xs text-destructive hover:underline">
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {emails.length === 0 && <p className="text-xs text-muted-foreground">No dispatch emails set -- alerts won&apos;t be delivered.</p>}
            </div>
            <div className={readOnly ? "hidden" : "mt-2 flex gap-2"}>
              <input
                type="email"
                placeholder="add an email"
                className="flex-1 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addEmail();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addEmail}>
                Add
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Delivery fees & split</h2>
        <p className="mb-2 text-sm text-muted-foreground">
          Delivery fee = base fee + (per-mile fee × one-way miles beyond the free radius). A delivery entirely within the
          free radius costs just the base fee.
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm">
            Base delivery fee ($)
            <input
              type="number"
              min={0}
              step="0.01"
              className="w-32 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={baseFee}
              onChange={(e) => setBaseFee(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Per-mile fee ($)
            <input
              type="number"
              min={0}
              step="0.01"
              className="w-32 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={perMileFee}
              onChange={(e) => setPerMileFee(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Free delivery miles
            <input
              type="number"
              min={0}
              step="0.1"
              className="w-32 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={freeMiles}
              onChange={(e) => setFreeMiles(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Driver payout split (%)
            <input
              type="number"
              min={0}
              max={100}
              step="1"
              className="w-32 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={payoutSplit}
              onChange={(e) => setPayoutSplit(e.target.value)}
            />
          </label>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Bundled delivery</h2>
        <p className="mb-2 text-sm text-muted-foreground">
          One driver picks up from several kitchens, then delivers once. Bundle fee = base fee + (per-mile fee × the
          farthest kitchen&apos;s one-way miles beyond the free radius) + (per-mile fee × every extra mile the other
          stops add) + the stop fee for each stop after the first. A bundle&apos;s route can&apos;t be longer than the
          max; extra orders start a new bundle.
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm">
            Stop fee ($)
            <input
              type="number"
              min={0}
              step="0.01"
              className="w-32 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={stopFee}
              onChange={(e) => setStopFee(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Max bundle route (miles)
            <input
              type="number"
              min={0.1}
              step="0.1"
              className="w-32 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={maxRouteMiles}
              onChange={(e) => setMaxRouteMiles(e.target.value)}
            />
          </label>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Claim window timers</h2>
        <p className="mb-2 text-sm text-muted-foreground">
          T1: dispatch alert. T2: customer offered pickup-or-refund. T3: auto-refund if unresolved. Must strictly increase.
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-sm">
            T1 (minutes)
            <input
              type="number"
              min={1}
              className="w-24 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={t1}
              onChange={(e) => setT1(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            T2 (minutes)
            <input
              type="number"
              min={1}
              className="w-24 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={t2}
              onChange={(e) => setT2(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            T3 (minutes)
            <input
              type="number"
              min={1}
              className="w-24 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
              value={t3}
              onChange={(e) => setT3(e.target.value)}
            />
          </label>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Delivery conflict rule</h2>
        <select
          className="w-56 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
          value={conflictRule}
          onChange={(e) => setConflictRule(e.target.value as "soft_warning" | "hard_block")}
        >
          <option value="soft_warning">Soft warning</option>
          <option value="hard_block">Hard block</option>
        </select>
      </section>

      {!readOnly && (
        <Button disabled={loading} onClick={save} className="self-start">
          Save region settings
        </Button>
      )}
    </fieldset>
  );
}
