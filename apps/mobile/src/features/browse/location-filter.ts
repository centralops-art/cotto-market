// Browse location filter (HANDOFF.md §61 group D): State, then Region, then
// City, built from the active kitchens so only places with kitchens are
// offered. Pure functions so they can be tested.

export interface LocatedVendor {
  region_id: string | null;
  city: string | null;
  state: string | null;
}

export interface RegionInfo {
  id: string;
  name: string;
  state: string;
}

export interface LocationFilter {
  state: string | null;
  regionId: string | null;
  /** cityKey(): lower-cased city + state, so "Springfield, IL" and "Springfield, MO" differ. */
  city: string | null;
}

export const NO_LOCATION_FILTER: LocationFilter = { state: null, regionId: null, city: null };

export interface LocationOption {
  value: string;
  label: string;
  count: number;
}

export interface LocationOptions {
  states: LocationOption[];
  regions: LocationOption[];
  cities: LocationOption[];
}

function tidy(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

function stateOf(v: LocatedVendor): string {
  return tidy(v.state).toUpperCase();
}

export function cityKey(city: string | null | undefined, state: string | null | undefined): string | null {
  const c = tidy(city).toLowerCase();
  const s = tidy(state).toUpperCase();
  return c && s ? `${c}|${s}` : null;
}

/** "Evanston, IL", or the city or state alone, or null. */
export function placeLabel(city: string | null | undefined, state: string | null | undefined): string | null {
  const label = [tidy(city), tidy(state).toUpperCase()].filter(Boolean).join(", ");
  return label || null;
}

export function matchesLocation(v: LocatedVendor, filter: LocationFilter): boolean {
  if (filter.state && stateOf(v) !== filter.state) return false;
  if (filter.regionId && v.region_id !== filter.regionId) return false;
  if (filter.city && cityKey(v.city, v.state) !== filter.city) return false;
  return true;
}

function sortOptions(list: LocationOption[]): LocationOption[] {
  return list.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Choices for each level. Regions are narrowed by the chosen state, cities by
 * the chosen state and region; counts are kitchens under that choice.
 */
export function buildLocationOptions(vendors: LocatedVendor[], regions: RegionInfo[], filter: LocationFilter): LocationOptions {
  const states = new Map<string, number>();
  for (const v of vendors) {
    const s = stateOf(v);
    if (s) states.set(s, (states.get(s) ?? 0) + 1);
  }

  const inState = vendors.filter((v) => !filter.state || stateOf(v) === filter.state);
  const regionById = new Map(regions.map((r) => [r.id, r]));
  const regionCounts = new Map<string, number>();
  for (const v of inState) {
    if (v.region_id && regionById.has(v.region_id)) regionCounts.set(v.region_id, (regionCounts.get(v.region_id) ?? 0) + 1);
  }

  const inRegion = inState.filter((v) => !filter.regionId || v.region_id === filter.regionId);
  const cities = new Map<string, LocationOption>();
  for (const v of inRegion) {
    const key = cityKey(v.city, v.state);
    if (!key) continue;
    const existing = cities.get(key);
    if (existing) existing.count += 1;
    else cities.set(key, { value: key, label: placeLabel(v.city, v.state)!, count: 1 });
  }

  return {
    states: sortOptions([...states].map(([s, count]) => ({ value: s, label: s, count }))),
    regions: sortOptions(
      [...regionCounts].map(([id, count]) => {
        const r = regionById.get(id)!;
        return { value: id, label: filter.state ? r.name : `${r.name} (${r.state})`, count };
      })
    ),
    cities: sortOptions([...cities.values()]),
  };
}

/** Choosing a level clears the narrower levels that no longer fit. */
export function setLocationLevel(
  filter: LocationFilter,
  level: keyof LocationFilter,
  value: string | null,
  regions: RegionInfo[]
): LocationFilter {
  if (level === "state") return { state: value, regionId: null, city: null };
  if (level === "regionId") {
    const region = regions.find((r) => r.id === value);
    return { state: region ? region.state.toUpperCase() : filter.state, regionId: value, city: null };
  }
  const cityState = value ? value.split("|")[1] ?? null : null;
  return { ...filter, state: cityState ?? filter.state, city: value };
}

/** Short text for the Location button. */
export function describeLocation(filter: LocationFilter, options: LocationOptions, regions: RegionInfo[]): string {
  if (filter.city) return options.cities.find((c) => c.value === filter.city)?.label ?? "City";
  if (filter.regionId) return regions.find((r) => r.id === filter.regionId)?.name ?? "Region";
  if (filter.state) return filter.state;
  return "All locations";
}
