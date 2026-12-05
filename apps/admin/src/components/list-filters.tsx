import Link from "next/link";
import type { ReactNode } from "react";

// Search + filter bar for the admin lists (HANDOFF.md §58 group 2). A plain
// GET form: filters live in the URL, so a filtered list can be bookmarked or
// shared, and it works without client-side JavaScript.

export const filterInputClass =
  "h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export function FilterBar({
  action,
  clearHref,
  active,
  children,
}: {
  action: string;
  /** Where "Clear" goes: the list with no search or filters (tab kept). */
  clearHref: string;
  /** Whether any search or filter is set (shows "Clear"). */
  active: boolean;
  children: ReactNode;
}) {
  return (
    <form action={action} method="get" className="mb-4 flex flex-wrap items-end gap-2" role="search">
      {children}
      <button
        type="submit"
        className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Search
      </button>
      {active && (
        <Link href={clearHref} className="h-9 px-2 text-sm leading-9 text-muted-foreground hover:underline">
          Clear
        </Link>
      )}
    </form>
  );
}

export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

/** Builds a list URL from params, dropping empty ones. */
export function listHref(path: string, params: Record<string, string | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}
