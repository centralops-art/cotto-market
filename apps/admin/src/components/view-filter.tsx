"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Option = { value: string; label: string };

/** The Global Admin's "Show" filter: every list and count on the dashboard
 * for one region, or exactly what one admin sees. */
export function ViewFilter({ value, regions, admins }: { value: string; regions: Option[]; admins: Option[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function change(next: string) {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/admin/view-filter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: next }),
    });
    const result = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    setSaving(false);
    if (result.error) return setError(result.error);
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label className="flex items-center gap-2">
        Show
        <select
          className="h-8 max-w-full rounded-md border border-border bg-background px-2 text-sm"
          value={value}
          disabled={saving || pending}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">All regions and admins</option>
          <optgroup label="One region">
            {regions.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </optgroup>
          {admins.length > 0 && (
            <optgroup label="What one admin sees">
              {admins.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {value && (
        <button type="button" className="text-muted-foreground underline" disabled={saving || pending} onClick={() => change("")}>
          Show everything
        </button>
      )}
      {error && <span className="text-destructive">{error}</span>}
    </div>
  );
}
