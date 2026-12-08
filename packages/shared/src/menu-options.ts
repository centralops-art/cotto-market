// Menu item customizations (HANDOFF.md §63 group 5).
//
// A dish has option groups (menu_items.option_groups, jsonb) and may allow a
// short special-instructions note (menu_items.allow_special_instructions).
// The customer's picks live on cart_items.customization, then are copied to
// order_items.customization at checkout.
//
// The database is the authority: migration 0089 validates option groups,
// resolves a cart line's picks (names, upcharges) and sets unit_price_cents.
// This file mirrors those rules so the app can show the price and errors
// before saving; customization-cases.json runs the same cases through both.

export const MAX_OPTION_GROUPS = 12;
export const MAX_OPTIONS_PER_GROUP = 20;
export const OPTION_NAME_MAX = 40;
export const OPTION_ID_MAX = 40;
export const MAX_UPCHARGE_CENTS = 10000;
export const SPECIAL_INSTRUCTIONS_MAX = 140;

/** Amount levels for groups with `amounts` on (condiments and the like). */
export type OptionLevel = "none" | "lite" | "regular" | "extra";
export const OPTION_LEVELS: readonly OptionLevel[] = ["none", "lite", "regular", "extra"];
export const OPTION_LEVEL_LABELS: Record<OptionLevel, string> = {
  none: "None",
  lite: "Lite",
  regular: "Regular",
  extra: "Extra",
};

export interface MenuOption {
  id: string;
  name: string;
  /** Upcharge when picked; 0 is free. */
  price_cents: number;
  /** Amounts groups only: added on top when the amount is Extra. */
  extra_price_cents?: number;
  /** Picked (at Regular, in an amounts group) until the customer changes it. */
  is_default?: boolean;
}

export interface MenuOptionGroup {
  id: string;
  name: string;
  /** Each picked option gets an amount: Lite, Regular or Extra (None = not picked). */
  amounts: boolean;
  /** At least this many picks; 1 or more makes the group required. */
  min: number;
  /** At most this many picks; null is no limit. */
  max: number | null;
  options: MenuOption[];
}

export interface OptionPick {
  option_id: string;
  /** Amounts groups only; Regular when left out. */
  level?: OptionLevel;
}

/** What the app sends: picks per group. A group left out takes its defaults. */
export interface CustomizationInput {
  v: 1;
  groups: Record<string, OptionPick[]>;
  note?: string;
}

export interface CustomizationLine {
  group_id: string;
  group: string;
  option_id: string;
  option: string;
  /** null outside amounts groups. "none" only for a default the customer removed. */
  level: OptionLevel | null;
  price_cents: number;
}

/** What the database stores after resolving: the input, plus names and prices. */
export interface Customization extends CustomizationInput {
  lines: CustomizationLine[];
  upcharge_cents: number;
}

export function isRequiredGroup(g: Pick<MenuOptionGroup, "min">): boolean {
  return g.min >= 1;
}

const ID_RE = /^[A-Za-z0-9_-]+$/;

function nameProblem(name: unknown, what: string): string | null {
  if (typeof name !== "string" || name.trim().length === 0) return `${what} needs a name.`;
  if (Array.from(name.trim()).length > OPTION_NAME_MAX) return `Group and choice names can be up to ${OPTION_NAME_MAX} characters.`;
  return null;
}

function centsProblem(cents: unknown): boolean {
  return typeof cents !== "number" || !Number.isInteger(cents) || cents < 0 || cents > MAX_UPCHARGE_CENTS;
}

/** Why a dish's option groups can't be saved, or null. Same checks as 0089's
 * menu_option_groups_problem. */
export function optionGroupsProblem(groups: unknown): string | null {
  if (!Array.isArray(groups)) return "Options must be a list.";
  if (groups.length > MAX_OPTION_GROUPS) return `A dish can have up to ${MAX_OPTION_GROUPS} option groups.`;
  const groupIds = new Set<string>();
  for (const g of groups as MenuOptionGroup[]) {
    if (!g || typeof g !== "object") return "Options must be a list.";
    if (typeof g.id !== "string" || !ID_RE.test(g.id) || g.id.length > OPTION_ID_MAX || groupIds.has(g.id)) {
      return "An option group has a bad id. Remove it and add it again.";
    }
    groupIds.add(g.id);
    const np = nameProblem(g.name, "Each option group");
    if (np) return np;
    const label = g.name.trim();
    if (typeof g.amounts !== "boolean") return `"${label}" is missing its amounts setting.`;
    if (!Array.isArray(g.options) || g.options.length === 0) return `"${label}" needs at least one choice.`;
    if (g.options.length > MAX_OPTIONS_PER_GROUP) return `"${label}" can have up to ${MAX_OPTIONS_PER_GROUP} choices.`;
    if (!Number.isInteger(g.min) || g.min < 0) return `"${label}" has a bad minimum.`;
    if (g.max !== null && (!Number.isInteger(g.max) || g.max < 1)) return `"${label}" has a bad maximum.`;
    if (g.min > (g.max ?? g.options.length) || g.min > g.options.length) {
      return `"${label}" asks for more picks than it allows.`;
    }
    const optionIds = new Set<string>();
    let defaults = 0;
    for (const o of g.options) {
      if (!o || typeof o !== "object") return `"${label}" has a bad choice.`;
      if (typeof o.id !== "string" || !ID_RE.test(o.id) || o.id.length > OPTION_ID_MAX || optionIds.has(o.id)) {
        return `A choice in "${label}" has a bad id. Remove it and add it again.`;
      }
      optionIds.add(o.id);
      const onp = nameProblem(o.name, `Each choice in "${label}"`);
      if (onp) return onp;
      if (centsProblem(o.price_cents)) return `Upcharges can be $0 to $${MAX_UPCHARGE_CENTS / 100}.`;
      if (o.extra_price_cents !== undefined && o.extra_price_cents !== 0) {
        if (!g.amounts) return `Only groups with amounts can charge for Extra.`;
        if (centsProblem(o.extra_price_cents)) return `Upcharges can be $0 to $${MAX_UPCHARGE_CENTS / 100}.`;
      }
      if (o.is_default !== undefined && typeof o.is_default !== "boolean") return `"${label}" has a bad default.`;
      if (o.is_default) defaults++;
    }
    if (g.max !== null && defaults > g.max) return `"${label}" has more defaults than it allows picks.`;
  }
  return null;
}

/** The picks a fresh form starts with: each group's defaults. */
export function defaultPicks(groups: readonly MenuOptionGroup[]): Record<string, OptionPick[]> {
  const out: Record<string, OptionPick[]> = {};
  for (const g of groups) {
    out[g.id] = g.options.filter((o) => o.is_default).map((o) => (g.amounts ? { option_id: o.id, level: "regular" } : { option_id: o.id }));
  }
  return out;
}

export class CustomizationError extends Error {}

/** Message for an item whose choices no longer match the menu. */
export const CHOICES_CHANGED = "The choices for this dish have changed. Remove it from your cart and add it again.";
/** Message for an older app build adding a dish with a required choice. */
export const UPDATE_FOR_CHOICES = "This dish has choices to make. Please update the Cotto app to order it.";

/**
 * Resolves a customer's picks against a dish's option groups: checks them,
 * adds names and prices. Throws CustomizationError with a customer-facing
 * message. Mirrors 0089's resolve_menu_customization.
 *
 * `input` that isn't version 1 (older builds send {}) only works for dishes
 * without a required group; the dish's defaults apply.
 */
export function resolveCustomization(
  groups: readonly MenuOptionGroup[],
  allowNote: boolean,
  input: unknown
): Customization {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<CustomizationInput>;
  const isV1 = raw.v === 1;
  if (!isV1 && groups.some(isRequiredGroup)) throw new CustomizationError(UPDATE_FOR_CHOICES);
  const picksByGroup = (isV1 && raw.groups && typeof raw.groups === "object" ? raw.groups : {}) as Record<string, unknown>;

  for (const gid of Object.keys(picksByGroup)) {
    if (!groups.some((g) => g.id === gid)) throw new CustomizationError(CHOICES_CHANGED);
  }

  const outGroups: Record<string, OptionPick[]> = {};
  const lines: CustomizationLine[] = [];
  let upcharge = 0;

  for (const g of groups) {
    let picks: OptionPick[];
    if (Object.prototype.hasOwnProperty.call(picksByGroup, g.id)) {
      const given = picksByGroup[g.id];
      if (!Array.isArray(given)) throw new CustomizationError(CHOICES_CHANGED);
      picks = given as OptionPick[];
    } else {
      // A group the customer never saw (added since) can't be required.
      if (isV1 && isRequiredGroup(g)) throw new CustomizationError(CHOICES_CHANGED);
      picks = defaultPicks([g])[g.id] ?? [];
    }

    const seen = new Set<string>();
    const chosen = new Map<string, OptionLevel | null>();
    for (const p of picks) {
      if (!p || typeof p !== "object" || typeof p.option_id !== "string") throw new CustomizationError(CHOICES_CHANGED);
      if (seen.has(p.option_id)) throw new CustomizationError(CHOICES_CHANGED);
      seen.add(p.option_id);
      if (!g.options.some((o) => o.id === p.option_id)) throw new CustomizationError(CHOICES_CHANGED);
      let level: OptionLevel | null = null;
      if (g.amounts) {
        level = p.level ?? "regular";
        if (!OPTION_LEVELS.includes(level)) throw new CustomizationError(CHOICES_CHANGED);
      } else if (p.level !== undefined) {
        throw new CustomizationError(CHOICES_CHANGED);
      }
      chosen.set(p.option_id, level);
    }

    const pickedCount = Array.from(chosen.values()).filter((l) => l !== "none").length;
    if (pickedCount < g.min) {
      throw new CustomizationError(
        g.min === 1 ? `Choose an option for "${g.name}".` : `Choose at least ${g.min} for "${g.name}".`
      );
    }
    if (g.max !== null && pickedCount > g.max) {
      throw new CustomizationError(g.max === 1 ? `Choose only one for "${g.name}".` : `Choose up to ${g.max} for "${g.name}".`);
    }

    const keptPicks: OptionPick[] = [];
    for (const o of g.options) {
      const has = chosen.has(o.id);
      const level = has ? chosen.get(o.id)! : null;
      if (g.amounts) {
        if (has && level !== "none") {
          const price = o.price_cents + (level === "extra" ? o.extra_price_cents ?? 0 : 0);
          keptPicks.push({ option_id: o.id, level: level! });
          lines.push({ group_id: g.id, group: g.name, option_id: o.id, option: o.name, level, price_cents: price });
          upcharge += price;
        } else if (o.is_default) {
          // Removed a default: the kitchen needs to see "No ketchup".
          keptPicks.push({ option_id: o.id, level: "none" });
          lines.push({ group_id: g.id, group: g.name, option_id: o.id, option: o.name, level: "none", price_cents: 0 });
        }
      } else if (has) {
        keptPicks.push({ option_id: o.id });
        lines.push({ group_id: g.id, group: g.name, option_id: o.id, option: o.name, level: null, price_cents: o.price_cents });
        upcharge += o.price_cents;
      }
    }
    outGroups[g.id] = keptPicks;
  }

  const out: Customization = { v: 1, groups: outGroups, lines, upcharge_cents: upcharge };
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (isV1 && note) {
    if (!allowNote) throw new CustomizationError("This kitchen doesn't take special instructions for this dish.");
    if (Array.from(note).length > SPECIAL_INSTRUCTIONS_MAX) {
      throw new CustomizationError(`Special instructions can be up to ${SPECIAL_INSTRUCTIONS_MAX} characters.`);
    }
    out.note = note;
  }
  return out;
}

/** Same dish, same picks, same note: one cart line. Order doesn't matter. */
export function customizationKey(c: unknown): string {
  const raw = (c && typeof c === "object" ? c : {}) as Partial<CustomizationInput>;
  if (raw.v !== 1) return "";
  const groups = raw.groups ?? {};
  const parts = Object.keys(groups)
    .sort()
    .map((gid) => {
      const picks = (groups[gid] ?? [])
        .filter((p) => p.level !== "none")
        .map((p) => `${p.option_id}:${p.level ?? ""}`)
        .sort();
      return `${gid}=${picks.join(",")}`;
    });
  return `${parts.join(";")}|${(raw.note ?? "").trim()}`;
}

function lineText(l: Pick<CustomizationLine, "option" | "level">): string {
  if (l.level === "none") return `No ${l.option}`;
  if (l.level === "lite" || l.level === "extra") return `${l.option} (${OPTION_LEVEL_LABELS[l.level]})`;
  return l.option;
}

/** Human lines for a stored customization, e.g. ["Size: Large",
 * "Condiments: Ketchup (Extra), No Mustard", "Note: cut in half"]. Empty for
 * none. Used on the cart, kitchen order, tracking and admin screens. */
export function customizationSummary(c: unknown): string[] {
  const raw = (c && typeof c === "object" ? c : {}) as Partial<Customization>;
  const out: string[] = [];
  if (Array.isArray(raw.lines)) {
    const byGroup = new Map<string, { name: string; parts: string[] }>();
    for (const l of raw.lines) {
      const entry = byGroup.get(l.group_id) ?? { name: l.group, parts: [] };
      entry.parts.push(lineText(l));
      byGroup.set(l.group_id, entry);
    }
    for (const { name, parts } of Array.from(byGroup.values())) out.push(`${name}: ${parts.join(", ")}`);
  }
  if (typeof raw.note === "string" && raw.note.trim()) out.push(`Note: ${raw.note.trim()}`);
  return out;
}

/** A short random id for a new group or choice. */
export function newOptionId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  for (let i = 0; i < 10; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

// ---- Templates -------------------------------------------------------------

export interface OptionTemplate {
  key: string;
  category: string;
  name: string;
  amounts: boolean;
  min: number;
  max: number | null;
  options: { name: string; is_default?: boolean }[];
}

/** Starter groups a kitchen can add and then edit (names, upcharges, picks).
 * Upcharges start at $0 (free); the kitchen sets its own. */
export const OPTION_TEMPLATES: readonly OptionTemplate[] = [
  {
    key: "condiments", category: "Sauces & toppings", name: "Condiments", amounts: false, min: 0, max: null,
    options: [{ name: "Ketchup" }, { name: "Mustard" }, { name: "Mayo" }, { name: "BBQ sauce" }, { name: "Hot sauce" }, { name: "Ranch" }, { name: "Relish" }, { name: "Honey mustard" }],
  },
  {
    key: "condiment_amount", category: "Sauces & toppings", name: "Condiment amount", amounts: true, min: 0, max: null,
    options: [{ name: "Ketchup" }, { name: "Mustard" }, { name: "Mayo" }, { name: "BBQ sauce" }, { name: "Hot sauce" }],
  },
  {
    key: "dressings", category: "Sauces & toppings", name: "Dressings", amounts: false, min: 0, max: 1,
    options: [{ name: "Ranch" }, { name: "Caesar" }, { name: "Balsamic vinaigrette" }, { name: "Italian" }, { name: "Blue cheese" }, { name: "Honey mustard" }, { name: "Oil & vinegar" }],
  },
  {
    key: "cheese", category: "Sauces & toppings", name: "Cheese", amounts: false, min: 0, max: 1,
    options: [{ name: "American" }, { name: "Cheddar" }, { name: "Swiss" }, { name: "Pepper jack" }, { name: "Provolone" }, { name: "Mozzarella" }],
  },
  {
    key: "protein_doneness", category: "Cooking", name: "Protein doneness", amounts: false, min: 1, max: 1,
    options: [{ name: "Rare" }, { name: "Medium rare" }, { name: "Medium", is_default: true }, { name: "Medium well" }, { name: "Well done" }],
  },
  {
    key: "eggs", category: "Cooking", name: "Eggs", amounts: false, min: 1, max: 1,
    options: [{ name: "Scrambled", is_default: true }, { name: "Over easy" }, { name: "Over medium" }, { name: "Over hard" }, { name: "Sunny side up" }, { name: "Poached" }],
  },
  {
    key: "spice_level", category: "Cooking", name: "Spice level", amounts: false, min: 1, max: 1,
    options: [{ name: "Mild", is_default: true }, { name: "Medium" }, { name: "Hot" }, { name: "Extra hot" }],
  },
  {
    key: "bread", category: "Sides & add-ons", name: "Bread / bun", amounts: false, min: 1, max: 1,
    options: [{ name: "White", is_default: true }, { name: "Wheat" }, { name: "Sourdough" }, { name: "Rye" }, { name: "Brioche bun" }, { name: "Lettuce wrap" }],
  },
  {
    key: "sides", category: "Sides & add-ons", name: "Sides", amounts: false, min: 1, max: 1,
    options: [{ name: "Fries" }, { name: "Side salad" }, { name: "Coleslaw" }, { name: "Fruit" }, { name: "Chips" }, { name: "Rice" }],
  },
  {
    key: "add_protein", category: "Sides & add-ons", name: "Add protein", amounts: false, min: 0, max: null,
    options: [{ name: "Chicken" }, { name: "Steak" }, { name: "Shrimp" }, { name: "Bacon" }, { name: "Tofu" }, { name: "Double patty" }],
  },
  {
    key: "drinks", category: "Sides & add-ons", name: "Drink options", amounts: false, min: 0, max: 1,
    options: [{ name: "Water" }, { name: "Soda" }, { name: "Lemonade" }, { name: "Iced tea" }, { name: "Juice" }],
  },
  {
    key: "size", category: "Changes", name: "Size", amounts: false, min: 1, max: 1,
    options: [{ name: "Small" }, { name: "Regular", is_default: true }, { name: "Large" }],
  },
  {
    key: "remove", category: "Changes", name: "Remove ingredients", amounts: false, min: 0, max: null,
    options: [{ name: "No onions" }, { name: "No tomato" }, { name: "No lettuce" }, { name: "No pickles" }, { name: "No cheese" }, { name: "No sauce" }],
  },
  {
    key: "dietary_swaps", category: "Changes", name: "Dietary swaps", amounts: false, min: 0, max: null,
    options: [{ name: "Gluten-free bread" }, { name: "Dairy-free cheese" }, { name: "Plant-based patty" }, { name: "Cauliflower rice" }],
  },
];

export const OPTION_TEMPLATE_CATEGORIES: readonly string[] = Array.from(new Set(OPTION_TEMPLATES.map((t) => t.category)));

/** A template as a new group with fresh ids, ready to edit. */
export function groupFromTemplate(t: OptionTemplate): MenuOptionGroup {
  return {
    id: newOptionId(),
    name: t.name,
    amounts: t.amounts,
    min: t.min,
    max: t.max,
    options: t.options.map((o) => ({ id: newOptionId(), name: o.name, price_cents: 0, ...(o.is_default ? { is_default: true } : {}) })),
  };
}

/** Reads a menu_items.option_groups value; anything malformed reads as none. */
export function readOptionGroups(value: unknown): MenuOptionGroup[] {
  return Array.isArray(value) && optionGroupsProblem(value) === null ? (value as MenuOptionGroup[]) : [];
}

/** "Required" / "Optional", plus pick limits, for editors and pickers. */
export function groupRuleText(g: Pick<MenuOptionGroup, "min" | "max">): string {
  if (g.min >= 1 && g.max === g.min) return g.min === 1 ? "Required · pick 1" : `Required · pick ${g.min}`;
  if (g.min >= 1) return g.max === null ? `Required · pick at least ${g.min}` : `Required · pick ${g.min}-${g.max}`;
  if (g.max === null) return "Optional";
  return g.max === 1 ? "Optional · pick up to 1" : `Optional · pick up to ${g.max}`;
}
