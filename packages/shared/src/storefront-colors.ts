import { HEX_COLOR_PATTERN, type ThemePalette } from "./storefront";

// Readable storefront colors from a kitchen's palette (HANDOFF.md §61 group
// B). The cook picks the background, card and accent colors; text is worked
// out here so it is always light on dark and dark on light. Used by the
// app's storefront and preview and by the kitchen website's editor.

const DARK_TEXT = "#1C1917";
const LIGHT_TEXT = "#FFFFFF";

/** Below this, prices and buttons are hard to read (WCAG large-text / UI 3:1). */
export const MIN_ACCENT_CONTRAST = 3;

function channels(hex: string): [number, number, number] {
  if (!HEX_COLOR_PATTERN.test(hex)) throw new Error(`Not a hex color: ${hex}`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** White or near-black, whichever reads better on this background. */
export function readableTextOn(background: string): string {
  return contrastRatio(LIGHT_TEXT, background) >= contrastRatio(DARK_TEXT, background) ? LIGHT_TEXT : DARK_TEXT;
}

/** `hex` mixed toward `toward` by `amount` (0-1), as a solid hex color. */
export function mixColors(hex: string, toward: string, amount: number): string {
  const [ar, ag, ab] = channels(hex);
  const [br, bg, bb] = channels(toward);
  return toHex([ar + (br - ar) * amount, ag + (bg - ag) * amount, ab + (bb - ab) * amount]);
}

/** `hex` with an alpha, for React Native / CSS (rgba()). */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export interface StorefrontColors {
  background: string;
  surface: string;
  accent: string;
  /** Text on the background, full strength and softer. */
  text: string;
  textMuted: string;
  textSubtle: string;
  /** Text on cards. */
  surfaceText: string;
  surfaceTextMuted: string;
  surfaceTextSubtle: string;
  /** Outlines (social links, top bar buttons) and empty stars. */
  border: string;
  /** True when the background is light (status bar, spinners). */
  isLight: boolean;
}

export function storefrontColors(palette: ThemePalette): StorefrontColors {
  const background = palette.primary;
  const text = readableTextOn(background);
  // No card color chosen: a shade of the background toward the text color,
  // like the old fixed "white at 10%" on dark backgrounds.
  const surface = palette.surface ?? mixColors(background, text, 0.08);
  const surfaceText = readableTextOn(surface);
  return {
    background,
    surface,
    accent: palette.accent,
    text,
    textMuted: withAlpha(text, 0.72),
    textSubtle: withAlpha(text, 0.55),
    surfaceText,
    surfaceTextMuted: withAlpha(surfaceText, 0.72),
    surfaceTextSubtle: withAlpha(surfaceText, 0.55),
    border: withAlpha(text, 0.3),
    isLight: text === DARK_TEXT,
  };
}

/** Warnings shown in the editor; the palette still saves. */
export function paletteWarnings(palette: ThemePalette): string[] {
  const colors = storefrontColors(palette);
  const warnings: string[] = [];
  if (contrastRatio(colors.accent, colors.background) < MIN_ACCENT_CONTRAST) {
    warnings.push("Your accent color is hard to see on the background. Links and buttons may be hard to read.");
  }
  if (contrastRatio(colors.accent, colors.surface) < MIN_ACCENT_CONTRAST) {
    warnings.push("Your accent color is hard to see on the cards. Dish prices may be hard to read.");
  }
  return warnings;
}
