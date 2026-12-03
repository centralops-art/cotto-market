import type { ZipChangePreview } from "@/lib/region-zips";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What a ZIP change will do, line by line (HANDOFF.md §50). */
export function ZipPreview({ preview }: { preview: ZipChangePreview }) {
  if (!preview.added.length && !preview.removed.length) {
    return <p className="text-sm text-muted-foreground">No ZIP changes.</p>;
  }
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {preview.added.map((a) => (
        <li key={`a-${a.zip}`} className={a.fromRegion ? "text-orange-600 dark:text-orange-400" : ""}>
          <span className="font-mono">+ {a.zip}</span>{" "}
          {a.fromRegion
            ? `moves here from ${a.fromRegion.name}${a.vendorsMoving ? `, with ${plural(a.vendorsMoving, "vendor")}` : " (no vendors)"}`
            : "new ZIP"}
          {a.waitlistedReleased > 0 && `; ${plural(a.waitlistedReleased, "waitlisted vendor")} go to pending review`}
        </li>
      ))}
      {preview.removed.map((r) => (
        <li key={`r-${r.zip}`} className={r.vendors ? "text-destructive" : ""}>
          <span className="font-mono">− {r.zip}</span>{" "}
          {r.vendors
            ? `has ${plural(r.vendors, "vendor")}, so it can't be removed. Move it to another region instead.`
            : "removed (no vendors)"}
        </li>
      ))}
    </ul>
  );
}
