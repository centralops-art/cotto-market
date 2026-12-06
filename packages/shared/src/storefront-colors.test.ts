import { describe, expect, it } from "vitest";
import {
  ACCENT_SWATCHES,
  BACKGROUND_SWATCHES,
  SURFACE_SWATCHES,
  THEME_PRESETS,
  parseThemePalette,
  presetPalette,
  themePaletteSchema,
} from "./storefront";
import {
  MIN_ACCENT_CONTRAST,
  contrastRatio,
  mixColors,
  paletteWarnings,
  readableTextOn,
  relativeLuminance,
  storefrontColors,
  withAlpha,
} from "./storefront-colors";

describe("contrast math", () => {
  it("matches the WCAG extremes", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#FFFFFF")).toBeCloseTo(1);
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1);
  });
  it("picks light text on dark and dark text on light", () => {
    expect(readableTextOn("#2B1D14")).toBe("#FFFFFF");
    expect(readableTextOn("#FFF8EE")).toBe("#1C1917");
    expect(readableTextOn("#FCA311")).toBe("#1C1917");
  });
  it("mixes and adds alpha", () => {
    expect(mixColors("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(mixColors("#123456", "#FFFFFF", 0)).toBe("#123456");
    expect(withAlpha("#FF8000", 0.5)).toBe("rgba(255,128,0,0.5)");
  });
});

describe("presets", () => {
  it("are valid palettes with unique names", () => {
    expect(new Set(THEME_PRESETS.map((p) => p.name)).size).toBe(THEME_PRESETS.length);
    for (const p of THEME_PRESETS) expect(themePaletteSchema.safeParse(presetPalette(p)).success).toBe(true);
  });
  it("keep the accent readable on both the background and the cards", () => {
    for (const p of THEME_PRESETS) {
      expect(contrastRatio(p.accent, p.primary), p.name).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
      expect(contrastRatio(p.accent, p.surface), p.name).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
      expect(paletteWarnings(presetPalette(p)), p.name).toEqual([]);
    }
  });
  it("keep body text readable (4.5:1) on the background and cards", () => {
    for (const p of THEME_PRESETS) {
      const c = storefrontColors(presetPalette(p));
      expect(contrastRatio(c.text, c.background), p.name).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.surfaceText, c.surface), p.name).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps the original three presets' colors", () => {
    expect(THEME_PRESETS.slice(0, 3).map((p) => [p.primary, p.accent])).toEqual([
      ["#2B1D14", "#D96A3E"],
      ["#1B3A2B", "#5FA777"],
      ["#3A1F2B", "#E88BA1"],
    ]);
  });
});

describe("swatches", () => {
  it("are valid hex colors with no repeats", () => {
    for (const list of [BACKGROUND_SWATCHES, SURFACE_SWATCHES, ACCENT_SWATCHES]) {
      expect(new Set(list).size).toBe(list.length);
      for (const hex of list) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
});

describe("storefrontColors", () => {
  it("derives a card color from the background when none is saved (old palettes)", () => {
    const c = storefrontColors({ primary: "#2B1D14", accent: "#D96A3E" });
    expect(c.surface).not.toBe("#2B1D14");
    expect(c.text).toBe("#FFFFFF");
    expect(c.surfaceText).toBe("#FFFFFF");
    expect(c.isLight).toBe(false);
  });
  it("uses dark text on a light background and white cards", () => {
    const c = storefrontColors({ primary: "#FFF8EE", accent: "#B4532A", surface: "#FFFFFF" });
    expect(c.text).toBe("#1C1917");
    expect(c.surfaceText).toBe("#1C1917");
    expect(c.isLight).toBe(true);
  });
  it("gives card text its own color when the cards contrast with the page", () => {
    const c = storefrontColors({ primary: "#1A1A1A", accent: "#E4572E", surface: "#FFFFFF" });
    expect(c.text).toBe("#FFFFFF");
    expect(c.surfaceText).toBe("#1C1917");
  });
});

describe("paletteWarnings", () => {
  it("warns when the accent disappears into the background or cards", () => {
    expect(paletteWarnings({ primary: "#FFFFFF", accent: "#FFF1F3", surface: "#FFFFFF" })).toHaveLength(2);
    expect(paletteWarnings({ primary: "#1A1A1A", accent: "#E4572E", surface: "#FFFFFF" })).toHaveLength(0);
    expect(paletteWarnings({ primary: "#1A1A1A", accent: "#FFFFFF", surface: "#FFFFFF" })).toHaveLength(1);
  });
});

describe("parseThemePalette", () => {
  it("keeps a saved palette, with or without a card color", () => {
    expect(parseThemePalette({ primary: "#111111", accent: "#EEEEEE" })).toEqual({ primary: "#111111", accent: "#EEEEEE" });
    expect(parseThemePalette({ primary: "#111111", accent: "#EEEEEE", surface: "#222222" }).surface).toBe("#222222");
  });
  it("falls back to Cotto Classic for empty or bad values", () => {
    expect(parseThemePalette({})).toEqual(presetPalette(THEME_PRESETS[0]));
    expect(parseThemePalette({ primary: "red", accent: "#EEEEEE" }).primary).toBe("#2B1D14");
  });
});
