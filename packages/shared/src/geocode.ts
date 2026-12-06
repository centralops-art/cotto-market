// Street-level address lookup on Mapbox (HANDOFF.md §58 group 4).
//
// Shared copy for the kitchen website (apps/kitchen). The mobile app still has
// its own copy in apps/mobile/src/lib/geocode.ts, with the same rules (left so the
// website work changed no app code); switch it to this one in the next app PR
// and delete that copy. Keep the rules the same until then.
//
// Before this, every address form took Mapbox's first answer whatever it
// was. For a made-up street in a real ZIP, that answer is the ZIP itself
// (or a similar-sounding street in another town), so the pin landed at the
// ZIP's center: wrong pickup/dropoff for drivers, wrong delivery distance.
// Now only a street-level match whose house number, ZIP and state agree
// with what was typed is accepted, and the matched address is shown back.


export interface StreetAddressInput {
  line1: string;
  city: string;
  state: string;
  zip: string;
}

export type StreetMatch =
  | { ok: true; coords: { lat: number; lng: number }; matched: string }
  | { ok: false; error: string };

/** The parts of a Mapbox v5 geocoding feature this check reads. */
export interface MapboxFeature {
  place_type?: string[];
  address?: string;
  text?: string;
  place_name?: string;
  center?: [number, number];
  context?: { id: string; text?: string; short_code?: string }[];
}

/** Leading house number of a street line ("123A Main St" -> "123"), or null. */
export function houseNumberOf(line1: string): string | null {
  return /^\s*(\d+)/.exec(line1)?.[1] ?? null;
}

// Street-type words and directions, dropped before comparing street names
// ("N Chicago Ave" ~ "Chicago Avenue"). Abbreviations map to one spelling.
const STREET_WORDS: Record<string, string> = {
  avenue: "avenue", ave: "avenue", av: "avenue",
  street: "street", st: "street", str: "street",
  road: "road", rd: "road",
  drive: "drive", dr: "drive",
  lane: "lane", ln: "lane",
  boulevard: "boulevard", blvd: "boulevard",
  court: "court", ct: "court",
  place: "place", pl: "place",
  plaza: "plaza", plz: "plaza",
  terrace: "terrace", ter: "terrace", terr: "terrace",
  circle: "circle", cir: "circle",
  parkway: "parkway", pkwy: "parkway",
  highway: "highway", hwy: "highway",
  way: "way", trail: "trail", trl: "trail",
  square: "square", sq: "square",
  north: "north", n: "north", south: "south", s: "south",
  east: "east", e: "east", west: "west", w: "west",
  northeast: "northeast", ne: "northeast", northwest: "northwest", nw: "northwest",
  southeast: "southeast", se: "southeast", southwest: "southwest", sw: "southwest",
};
// Street-type words that also tell streets apart ("Battery Place" vs
// "Battery Park Plaza"): compared when both sides have one.
const STREET_TYPES = new Set(["avenue", "street", "road", "drive", "lane", "boulevard", "court", "place", "plaza", "terrace", "circle", "parkway", "highway", "way", "trail", "square"]);
const ORDINALS: Record<string, string> = {
  first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th",
  sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
};

/** Street name words without house number, unit, street type or direction. */
export function streetNameParts(street: string): { core: string[]; type: string | null } {
  const words = street
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/#/g, " # ")
    .split(/\s+/)
    .filter(Boolean);
  // Drop the house number, and anything from a unit marker on.
  const unitAt = words.findIndex((w) => ["#", "apt", "unit", "suite", "ste", "fl", "floor", "rm"].includes(w));
  const kept = (unitAt >= 0 ? words.slice(0, unitAt) : words).filter((w, i) => !(i === 0 && /^\d+[a-z]?$/.test(w) && !/^\d+(st|nd|rd|th)$/.test(w)));
  const core: string[] = [];
  const directions: string[] = [];
  let type: string | null = null;
  for (const w of kept) {
    const mapped = STREET_WORDS[w];
    if (mapped && STREET_TYPES.has(mapped)) type = mapped;
    else if (mapped) directions.push(mapped);
    else core.push(ORDINALS[w] ?? w);
  }
  // A street named only by a direction ("W North Ave") is named by the last
  // one; an earlier one is the prefix.
  return { core: core.length ? core : directions.slice(-1), type };
}

function editDistance(a: string, b: string): number {
  // One row at a time (Levenshtein); written without indexed reads that the
  // shared package's noUncheckedIndexedAccess would flag.
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const sub = (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      cur.push(Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, sub));
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Same word, allowing one typo in words of 5+ letters ("Chicgo" ~ "Chicago"). */
function sameWord(a: string, b: string): boolean {
  return a === b || (Math.min(a.length, b.length) >= 5 && editDistance(a, b) <= 1);
}

/** True when the typed street and Mapbox's street name are the same street. */
export function sameStreet(typed: string, found: string): boolean {
  const a = streetNameParts(typed);
  const b = streetNameParts(found);
  if (!a.core.length || a.core.length !== b.core.length) return false;
  if (a.type && b.type && a.type !== b.type) return false;
  return a.core.every((w, i) => sameWord(w, b.core[i] ?? ""));
}

function contextValue(f: MapboxFeature, kind: string) {
  return f.context?.find((c) => c.id.split(".")[0] === kind);
}

/** "1501 Chicago Avenue, Evanston, Illinois 60201" (country dropped). */
function matchedLabel(f: MapboxFeature): string {
  return (f.place_name ?? "").replace(/, United States$/, "");
}

/**
 * Picks the first feature that is a street address with the same house
 * number, ZIP and state as the input; otherwise explains what's wrong.
 * Pure (no network), so it's unit tested with real Mapbox responses.
 */
export function pickStreetMatch(features: MapboxFeature[], input: StreetAddressInput): StreetMatch {
  const number = houseNumberOf(input.line1);
  if (!number) return { ok: false, error: "Start the street address with the house number, like 123 Main St." };
  const zip = input.zip.trim();
  const state = input.state.trim().toUpperCase();

  const numbered = features.filter(
    (f) => f.place_type?.includes("address") && f.address && houseNumberOf(f.address) === number && f.center
  );
  // Mapbox forgives spelling, so it can return a different street with the
  // same number ("1 Battery Park Plz" -> "1 Battery Place"): names must match.
  const addresses = numbered.filter((f) => sameStreet(input.line1, f.text ?? ""));
  for (const f of addresses) {
    const fZip = contextValue(f, "postcode")?.text;
    const fState = contextValue(f, "region")?.short_code?.replace(/^US-/i, "").toUpperCase();
    if (fZip === zip && fState === state) {
      const [lng, lat] = f.center!;
      return { ok: true, coords: { lat, lng }, matched: matchedLabel(f) };
    }
  }
  // Found the street address, but somewhere else: say where, so it's an easy fix.
  const near = addresses[0];
  if (near) {
    const fZip = contextValue(near, "postcode")?.text;
    const fState = contextValue(near, "region")?.short_code?.replace(/^US-/i, "").toUpperCase();
    if (fState && fState !== state) {
      return { ok: false, error: `We found ${matchedLabel(near)}, which is in ${fState}, not ${state}. Check the address.` };
    }
    if (fZip && fZip !== zip) {
      return { ok: false, error: `We found ${matchedLabel(near)}. Its ZIP is ${fZip}, not ${zip}. Fix the ZIP and try again.` };
    }
  }
  // Same number on a differently named street: show it, the typed name may
  // just be spelled differently ("MLK Dr" vs "Martin Luther King Jr Drive").
  const similar = numbered[0];
  if (similar) {
    return {
      ok: false,
      error: `We couldn't find ${input.line1.trim()}. The closest match is ${matchedLabel(similar)}. If that's the place, type the street that way; otherwise check the address.`,
    };
  }
  return {
    ok: false,
    error: `We couldn't find ${input.line1.trim()} in ${zip}. Check the house number and street name. If it's right, contact Cotto support.`,
  };
}

/** Looks up a street address on Mapbox and applies pickStreetMatch. The
 * token is a public Mapbox token (each app passes its own). */
export async function geocodeStreetAddress(input: StreetAddressInput, mapboxToken: string | undefined): Promise<StreetMatch> {
  if (!mapboxToken) return { ok: false, error: "Mapbox isn't configured." };
  const query = encodeURIComponent(`${input.line1}, ${input.city}, ${input.state} ${input.zip}`);
  try {
    const res = await fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${query}.json?access_token=${encodeURIComponent(mapboxToken)}&country=us&types=address&autocomplete=false&limit=5`
    );
    if (!res.ok) return { ok: false, error: "Couldn't reach Mapbox. Check your connection and try again." };
    const json = (await res.json()) as { features?: MapboxFeature[] };
    return pickStreetMatch(json.features ?? [], input);
  } catch {
    return { ok: false, error: "Couldn't reach Mapbox. Check your connection and try again." };
  }
}
