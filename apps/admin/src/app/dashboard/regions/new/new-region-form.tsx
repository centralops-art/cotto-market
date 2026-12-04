"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { US_TIME_ZONES } from "@/lib/states";
import type { ZipChangePreview } from "@/lib/region-zips";
import { ZipPreview } from "../zip-preview";

type StateOption = { code: string; name: string; time_zone: string; is_open: boolean };

export function NewRegionForm({
  regions,
  defaultCopyFromId,
  states,
  defaultState,
}: {
  regions: { id: string; name: string }[];
  defaultCopyFromId: string;
  states: StateOption[];
  defaultState: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [stateCode, setStateCode] = useState(defaultState);
  const [timeZone, setTimeZone] = useState(states.find((s) => s.code === defaultState)?.time_zone ?? "America/Chicago");
  const selectedState = states.find((s) => s.code === stateCode);
  const [copyFromId, setCopyFromId] = useState(defaultCopyFromId);
  const [zipText, setZipText] = useState("");
  const [preview, setPreview] = useState<ZipChangePreview | null>(null);
  const [previewedZips, setPreviewedZips] = useState<string | null>(null);
  const [confirmMoves, setConfirmMoves] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(dryRun: boolean) {
    setError(null);
    setLoading(true);
    const res = await fetch("/api/admin/regions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, copyFromId, state: stateCode, timeZone, zipCodes: zipText, dryRun, confirmMoves }),
    });
    const result = (await res.json()) as { ok?: boolean; id?: string; error?: string; preview?: ZipChangePreview };
    setLoading(false);
    if (result.preview) {
      setPreview(result.preview);
      setPreviewedZips(zipText + "|" + stateCode);
    }
    if (result.error) return setError(result.error);
    if (!dryRun && result.id) router.push(`/dashboard/regions/${result.id}`);
  }

  const stale = previewedZips !== zipText + "|" + stateCode;
  const needsPreview = zipText.trim() !== "" && (!preview || stale);

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Region name
        <input
          className="rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Northwest Suburbs"
        />
      </label>

      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-sm">
          State
          <select
            className="w-56 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
            value={stateCode}
            onChange={(e) => {
              setStateCode(e.target.value);
              const next = states.find((s) => s.code === e.target.value);
              if (next) setTimeZone(next.time_zone);
            }}
          >
            {states.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
                {s.is_open ? "" : " (not open)"}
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
      {selectedState && !selectedState.is_open && (
        <p className="text-sm text-muted-foreground">
          {selectedState.name} isn&apos;t open yet: kitchens in this region stay waitlisted until you open it on the States page.
        </p>
      )}

      <label className="flex flex-col gap-1 text-sm">
        Copy settings from
        <select
          className="w-64 rounded-md border border-input bg-transparent px-3 py-1.5 text-sm"
          value={copyFromId}
          onChange={(e) => setCopyFromId(e.target.value)}
        >
          {regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        ZIP codes (optional, separated by commas or spaces)
        <textarea
          className="min-h-24 rounded-md border border-input bg-transparent px-3 py-2 font-mono text-sm"
          value={zipText}
          onChange={(e) => setZipText(e.target.value)}
        />
      </label>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {preview && !stale && (
        <div className="flex flex-col gap-3 rounded-md bg-muted/50 p-3">
          <ZipPreview preview={preview} />
          {preview.hasMoves && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={confirmMoves} onChange={(e) => setConfirmMoves(e.target.checked)} />
              Move the orange ZIPs to the new region, with their vendors
            </label>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={loading || !zipText.trim()} onClick={() => submit(true)}>
          Preview ZIPs
        </Button>
        <Button
          type="button"
          disabled={loading || !name.trim() || needsPreview || (!!preview && !stale && preview.hasMoves && !confirmMoves)}
          onClick={() => submit(false)}
        >
          Create region
        </Button>
      </div>
    </div>
  );
}
