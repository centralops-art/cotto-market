// Plain-text order lines for emails (HANDOFF.md §63 group 5). Mirrors
// customizationSummary in packages/shared/src/menu-options.ts (edge functions
// don't import packages/shared, §5).

interface StoredLine {
  group_id: string;
  group: string;
  option: string;
  level: string | null;
}

export function customizationSummary(c: unknown): string[] {
  const raw = (c && typeof c === "object" ? c : {}) as { lines?: StoredLine[]; note?: string };
  const out: string[] = [];
  if (Array.isArray(raw.lines)) {
    const byGroup = new Map<string, { name: string; parts: string[] }>();
    for (const l of raw.lines) {
      const entry = byGroup.get(l.group_id) ?? { name: l.group, parts: [] };
      entry.parts.push(
        l.level === "none" ? `No ${l.option}` : l.level === "lite" ? `${l.option} (Lite)` : l.level === "extra" ? `${l.option} (Extra)` : l.option
      );
      byGroup.set(l.group_id, entry);
    }
    for (const { name, parts } of byGroup.values()) out.push(`${name}: ${parts.join(", ")}`);
  }
  if (typeof raw.note === "string" && raw.note.trim()) out.push(`Note: ${raw.note.trim()}`);
  return out;
}

/** "2x Burger - $31.50" plus indented choices, one item after another. */
export function orderItemsText(
  items: { name_snapshot: string; quantity: number; unit_price_cents: number; customization: unknown }[]
): string {
  return items
    .map((i) => {
      const head = `${i.quantity}x ${i.name_snapshot} - $${((i.unit_price_cents * i.quantity) / 100).toFixed(2)}`;
      return [head, ...customizationSummary(i.customization).map((l) => `    ${l}`)].join("\n");
    })
    .join("\n");
}
