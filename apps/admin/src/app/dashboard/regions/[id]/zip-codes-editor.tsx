"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ZipChangePreview } from "@/lib/region-zips";
import { ZipPreview } from "../zip-preview";

type OtherRegion = { id: string; name: string; zip_codes: string[] };

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json()) as { ok?: boolean; error?: string; preview?: ZipChangePreview; releasedEmailsSent?: number; emailErrors?: string[] };
}

/**
 * Edit a region's ZIP list (HANDOFF.md §50). Preview first: it shows ZIPs that
 * move in from other regions (their vendors follow) and ZIPs that can't be
 * removed because vendors are there; those get a "move to" prompt instead.
 */
export function ZipCodesEditor({
  regionId,
  zipCodes,
  otherRegions,
  readOnly = false,
}: {
  regionId: string;
  zipCodes: string[];
  otherRegions: OtherRegion[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState(zipCodes.join(", "));
  const [preview, setPreview] = useState<ZipChangePreview | null>(null);
  const [previewedText, setPreviewedText] = useState<string | null>(null);
  const [confirmMoves, setConfirmMoves] = useState(false);
  const [moveTargets, setMoveTargets] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const stale = previewedText !== text;

  async function runPreview() {
    setError(null);
    setSaved(null);
    setLoading(true);
    const result = await post(`/api/admin/regions/${regionId}/zip-codes`, { zipCodes: text, dryRun: true });
    setLoading(false);
    if (result.error || !result.preview) return setError(result.error ?? "Couldn't preview the change");
    setPreview(result.preview);
    setPreviewedText(text);
    setConfirmMoves(false);
  }

  async function save() {
    setError(null);
    setLoading(true);
    const result = await post(`/api/admin/regions/${regionId}/zip-codes`, { zipCodes: text, confirmMoves });
    setLoading(false);
    if (result.error) {
      if (result.preview) setPreview(result.preview);
      return setError(result.error);
    }
    setPreview(null);
    setPreviewedText(null);
    const emailed = result.releasedEmailsSent ?? 0;
    setSaved(`ZIP codes saved.${emailed ? ` Emailed ${emailed} vendor(s) that their area is open.` : ""}`);
    if (result.emailErrors?.length) setError(`Some emails failed: ${result.emailErrors.join("; ")}`);
    router.refresh();
  }

  // Blocked removal -> move the ZIP (and its vendors) to the chosen region.
  async function moveZip(zip: string) {
    const target = otherRegions.find((r) => r.id === moveTargets[zip]);
    if (!target) return setError(`Choose a region to move ${zip} to`);
    const count = preview?.removed.find((r) => r.zip === zip)?.vendors ?? 0;
    if (!window.confirm(`Move ZIP ${zip} and its ${count} vendor(s) to ${target.name}?`)) return;
    setError(null);
    setLoading(true);
    const result = await post(`/api/admin/regions/${target.id}/zip-codes`, {
      zipCodes: [...target.zip_codes, zip],
      confirmMoves: true,
    });
    setLoading(false);
    if (result.error) return setError(result.error);
    setSaved(`Moved ${zip} to ${target.name}.`);
    setPreview(null);
    setPreviewedText(null);
    router.refresh();
  }

  if (readOnly) {
    return (
      <section className="mb-8 flex flex-col gap-3 rounded-lg border border-border p-4">
        <h2 className="text-lg font-semibold">ZIP codes</h2>
        <p className="text-sm text-muted-foreground">Kitchens in these ZIPs belong to this region.</p>
        <p className="font-mono text-sm">{zipCodes.join(", ") || "None"}</p>
      </section>
    );
  }

  const blockedZips = preview?.removed.filter((r) => r.vendors > 0) ?? [];

  return (
    <section className="mb-8 flex flex-col gap-3 rounded-lg border border-border p-4">
      <h2 className="text-lg font-semibold">ZIP codes</h2>
      <p className="text-sm text-muted-foreground">
        Kitchens in these ZIPs belong to this region. Adding a ZIP that another region has moves it here, with its vendors.
        A ZIP with vendors can&apos;t be removed, only moved to another region.
      </p>
      <textarea
        className="min-h-24 rounded-md border border-input bg-transparent px-3 py-2 font-mono text-sm"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(null);
        }}
        aria-label="ZIP codes, separated by commas or spaces"
      />

      {error && <p className="text-sm text-destructive">{error}</p>}
      {saved && <p className="text-sm text-green-600 dark:text-green-400">{saved}</p>}

      {preview && !stale && (
        <div className="flex flex-col gap-3 rounded-md bg-muted/50 p-3">
          <ZipPreview preview={preview} />

          {blockedZips.map((r) => (
            <div key={r.zip} className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                Move <span className="font-mono">{r.zip}</span> to
              </span>
              <select
                className="rounded-md border border-input bg-transparent px-2 py-1 text-sm"
                value={moveTargets[r.zip] ?? ""}
                onChange={(e) => setMoveTargets({ ...moveTargets, [r.zip]: e.target.value })}
              >
                <option value="">choose a region</option>
                {otherRegions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <Button type="button" variant="outline" disabled={loading || !moveTargets[r.zip]} onClick={() => moveZip(r.zip)}>
                Move ZIP
              </Button>
              {otherRegions.length === 0 && (
                <span className="text-muted-foreground">You have no other region to move it to.</span>
              )}
            </div>
          ))}

          {preview.hasMoves && !preview.blocked && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={confirmMoves} onChange={(e) => setConfirmMoves(e.target.checked)} />
              Move the orange ZIPs here, with their vendors
            </label>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={loading} onClick={runPreview}>
          Preview changes
        </Button>
        <Button
          type="button"
          disabled={loading || !preview || stale || preview.blocked || (preview.hasMoves && !confirmMoves) || (!preview.added.length && !preview.removed.length)}
          onClick={save}
        >
          Save ZIP codes
        </Button>
      </div>
    </section>
  );
}
