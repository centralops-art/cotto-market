import { z } from "zod";

export const ALLERGENS = [
  "peanuts",
  "tree_nuts",
  "dairy",
  "eggs",
  "soy",
  "wheat_gluten",
  "fish",
  "shellfish",
  "sesame",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  peanuts: "Peanuts",
  tree_nuts: "Tree nuts",
  dairy: "Dairy",
  eggs: "Eggs",
  soy: "Soy",
  wheat_gluten: "Wheat/Gluten",
  fish: "Fish",
  shellfish: "Shellfish",
  sesame: "Sesame",
};

export const LAYOUT_STYLES = ["compact_list", "detail_list", "image_grid", "detail_grid"] as const;
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];

export const LAYOUT_STYLE_LABELS: Record<LayoutStyle, string> = {
  compact_list: "Compact list",
  detail_list: "Detail list",
  image_grid: "Image grid",
  detail_grid: "Detail grid",
};

// A storefront's colors (vendors.theme_palette, jsonb):
// - primary: the page background
// - accent: prices, links and highlighted buttons
// - surface (optional, added 2026-12-06): dish cards and boxes; when
//   missing, a shade of the background (storefrontColors).
// Text color is never stored: it is worked out from each background so it
// stays readable (storefront-colors.ts). The first three presets are the
// originals; each preset's accent passes a 3:1 contrast check on both its
// background and its cards (tested).
export const THEME_PRESETS = [
  { name: "Cotto Classic", primary: "#2B1D14", accent: "#D96A3E", surface: "#3A2A1F" },
  { name: "Fresh Market", primary: "#1B3A2B", accent: "#5FA777", surface: "#244A38" },
  { name: "Bakery Blush", primary: "#3A1F2B", accent: "#E88BA1", surface: "#4A2938" },
  { name: "Midnight", primary: "#14213D", accent: "#FCA311", surface: "#1E2F55" },
  { name: "Smokehouse", primary: "#1A1A1A", accent: "#E4572E", surface: "#2A2A2A" },
  { name: "Seaside", primary: "#0F3B46", accent: "#FFB86B", surface: "#17505E" },
  { name: "Berry Patch", primary: "#2D1B3D", accent: "#F2A7C3", surface: "#3D2652" },
  { name: "Vanilla Cream", primary: "#FFF8EE", accent: "#B4532A", surface: "#FFFFFF" },
  { name: "Garden Sage", primary: "#EEF3EC", accent: "#2F6B45", surface: "#FFFFFF" },
  { name: "Pastry Pink", primary: "#FFF1F3", accent: "#B03A5B", surface: "#FFFFFF" },
  { name: "Lemon Bar", primary: "#FFFBEA", accent: "#8A5A00", surface: "#FFFFFF" },
  { name: "Slate", primary: "#F3F4F6", accent: "#1D4ED8", surface: "#FFFFFF" },
] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const themePaletteSchema = z.object({
  primary: z.string().regex(HEX_COLOR_PATTERN, "Use a hex color like #2B1D14"),
  accent: z.string().regex(HEX_COLOR_PATTERN, "Use a hex color like #D96A3E"),
  surface: z.string().regex(HEX_COLOR_PATTERN, "Use a hex color like #3A2A1F").optional(),
});
export type ThemePalette = z.infer<typeof themePaletteSchema>;

/** A kitchen's saved palette, or Cotto Classic when it has none or it is invalid. */
export function parseThemePalette(value: unknown): ThemePalette {
  const parsed = themePaletteSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const { primary, accent, surface } = THEME_PRESETS[0];
  return { primary, accent, surface };
}

/** The palette a preset saves. */
export function presetPalette(preset: ThemePreset): ThemePalette {
  return { primary: preset.primary, accent: preset.accent, surface: preset.surface };
}

/** Swatches offered for each color (any hex can also be typed). */
export const BACKGROUND_SWATCHES = [
  "#2B1D14", "#1A1A1A", "#14213D", "#1B3A2B", "#0F3B46", "#3A1F2B", "#2D1B3D", "#4A3426",
  "#FFFFFF", "#FFF8EE", "#FFFBEA", "#EEF3EC", "#FFF1F3", "#F3F4F6", "#F5EBDD", "#E8F1F8",
] as const;
export const SURFACE_SWATCHES = [
  "#3A2A1F", "#2A2A2A", "#1E2F55", "#244A38", "#17505E", "#4A2938", "#3D2652", "#5A4434",
  "#FFFFFF", "#FFFDF8", "#F7F1E6", "#F9FAFB", "#FDF2F4", "#F1F6EF", "#FEF9E7", "#EAF2F8",
] as const;
export const ACCENT_SWATCHES = [
  "#D96A3E", "#E4572E", "#FCA311", "#FFB86B", "#F2C14E", "#5FA777", "#3DB2A6", "#5AA9E6",
  "#E88BA1", "#B983FF", "#B4532A", "#8A5A00", "#2F6B45", "#1D4ED8", "#B03A5B", "#6D28D9",
] as const;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const dayHoursSchema = z.object({
  closed: z.boolean(),
  open: z.string().regex(TIME_PATTERN, "Use HH:MM (24hr)"),
  close: z.string().regex(TIME_PATTERN, "Use HH:MM (24hr)"),
});
export type DayHours = z.infer<typeof dayHoursSchema>;

export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const weekHoursSchema = z.object({
  monday: dayHoursSchema,
  tuesday: dayHoursSchema,
  wednesday: dayHoursSchema,
  thursday: dayHoursSchema,
  friday: dayHoursSchema,
  saturday: dayHoursSchema,
  sunday: dayHoursSchema,
});
export type WeekHours = z.infer<typeof weekHoursSchema>;

export function defaultWeekHours(): WeekHours {
  const day: DayHours = { closed: false, open: "09:00", close: "17:00" };
  return {
    monday: { ...day },
    tuesday: { ...day },
    wednesday: { ...day },
    thursday: { ...day },
    friday: { ...day },
    saturday: { ...day },
    sunday: { ...day, closed: true },
  };
}

export const storefrontBasicsSchema = z.object({
  storefrontName: z.string().trim().min(1, "Storefront name is required"),
  tagline: z.string().trim().max(140).optional().or(z.literal("")),
});
export type StorefrontBasicsInput = z.infer<typeof storefrontBasicsSchema>;

export const teamMemberSchema = z.object({
  displayName: z.string().trim().min(1, "Name is required"),
  roleTitle: z.string().trim().max(60).optional().or(z.literal("")),
  bio: z.string().trim().max(500).optional().or(z.literal("")),
});
export type TeamMemberInput = z.infer<typeof teamMemberSchema>;

export const menuCategorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required"),
});
export type MenuCategoryInput = z.infer<typeof menuCategorySchema>;

export const menuItemSchema = z.object({
  name: z.string().trim().min(1, "Item name is required"),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  ingredients: z.string().trim().max(500).optional().or(z.literal("")),
  priceCents: z.coerce.number().int().min(0, "Price can't be negative"),
  allergens: z.array(z.enum(ALLERGENS)),
});
export type MenuItemInput = z.infer<typeof menuItemSchema>;
