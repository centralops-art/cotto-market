import { DEFAULT_FOOD_TAGS, foodTagKey } from "@cotto/shared";

/** Browse's food-type filter (HANDOFF.md §63 group 3). Options are the tags
 * active kitchens actually use, defaults and custom alike, so a choice never
 * leads to an empty list. Several can be picked; a kitchen matches if it has
 * any of them. */

export interface FoodTypeOption {
  key: string;
  label: string;
  count: number;
}

const DEFAULT_LABELS = new Map(DEFAULT_FOOD_TAGS.map((t) => [foodTagKey(t), t]));

export function buildFoodTypeOptions(vendors: { food_tags?: string[] | null }[]): FoodTypeOption[] {
  const counts = new Map<string, number>();
  // Custom tags: the spelling used by the most kitchens wins.
  const spellings = new Map<string, Map<string, number>>();
  for (const v of vendors) {
    const seen = new Set<string>();
    for (const tag of v.food_tags ?? []) {
      const key = foodTagKey(tag);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const s = spellings.get(key) ?? new Map<string, number>();
      s.set(tag.trim(), (s.get(tag.trim()) ?? 0) + 1);
      spellings.set(key, s);
    }
  }
  const options: FoodTypeOption[] = [];
  counts.forEach((count, key) => {
    const custom = [...(spellings.get(key) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
    options.push({ key, label: DEFAULT_LABELS.get(key) ?? custom ?? key, count });
  });
  return options.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function matchesFoodTypes(vendor: { food_tags?: string[] | null }, selectedKeys: readonly string[]): boolean {
  if (selectedKeys.length === 0) return true;
  const keys = new Set((vendor.food_tags ?? []).map(foodTagKey));
  return selectedKeys.some((k) => keys.has(k));
}
