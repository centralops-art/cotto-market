"use client";

import {
  ACCENT_SWATCHES,
  BACKGROUND_SWATCHES,
  HEX_COLOR_PATTERN,
  LAYOUT_STYLES,
  LAYOUT_STYLE_LABELS,
  SURFACE_SWATCHES,
  THEME_PRESETS,
  paletteWarnings,
  parseThemePalette,
  presetPalette,
  storefrontColors,
  type LayoutStyle,
  type ThemePalette,
} from "@cotto/shared";
import { useState } from "react";
import { Button } from "@/components/button";
import { Chip, errorMessage, inputClass, SaveStatus, Section } from "@/components/form";
import { cn } from "@/lib/utils";

type ColorKey = "primary" | "surface" | "accent";

const COLOR_ROWS: { key: ColorKey; label: string; hint: string; swatches: readonly string[] }[] = [
  { key: "primary", label: "Background", hint: "The page behind everything.", swatches: BACKGROUND_SWATCHES },
  { key: "surface", label: "Cards", hint: "Dish cards and boxes.", swatches: SURFACE_SWATCHES },
  { key: "accent", label: "Accent", hint: "Prices, links and buttons.", swatches: ACCENT_SWATCHES },
];

function samePalette(a: ThemePalette, b: ThemePalette) {
  return a.primary === b.primary && a.accent === b.accent && (a.surface ?? null) === (b.surface ?? null);
}

/** Same controls as the app's Theme section (HANDOFF.md §61 group B). */
export function ThemeLayoutSection({
  themePalette,
  layoutStyle,
  onSaveTheme,
  onSaveLayout,
}: {
  themePalette: unknown;
  layoutStyle: LayoutStyle;
  onSaveTheme: (palette: ThemePalette) => Promise<void>;
  onSaveLayout: (layout: LayoutStyle) => Promise<void>;
}) {
  const [palette, setPalette] = useState<ThemePalette>(() => parseThemePalette(themePalette));
  const [layout, setLayout] = useState<LayoutStyle>(layoutStyle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const colors = storefrontColors(palette);
  const warnings = paletteWarnings(palette);

  async function save(fn: () => Promise<void>, onFail?: () => void) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await fn();
      setSaved(true);
    } catch (err) {
      onFail?.();
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function savePalette(next: ThemePalette) {
    const previous = palette;
    setPalette(next);
    void save(
      () => onSaveTheme(next),
      () => setPalette(previous)
    );
  }

  function selectLayout(next: LayoutStyle) {
    setLayout(next);
    void save(() => onSaveLayout(next));
  }

  return (
    <Section id="theme" title="Theme & layout" description="Colors and how your menu is laid out on your storefront. Text color follows your background so it stays readable. Changes save right away.">
      <div className="space-y-2 rounded-lg p-4" style={{ backgroundColor: colors.background }} aria-label="Color preview">
        <p className="font-bold" style={{ color: colors.text }}>
          Your kitchen
        </p>
        <div className="rounded-md p-3" style={{ backgroundColor: colors.surface }}>
          <p className="font-semibold" style={{ color: colors.surfaceText }}>
            Sample dish
          </p>
          <p className="text-sm" style={{ color: colors.surfaceTextMuted }}>
            Fresh and local
          </p>
          <p style={{ color: colors.accent }}>$12.00</p>
        </div>
        <p className="text-sm" style={{ color: colors.accent }}>
          Directions
        </p>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold">Presets</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Theme presets">
          {THEME_PRESETS.map((preset) => (
            <Chip key={preset.name} on={samePalette(palette, presetPalette(preset))} disabled={busy} onClick={() => savePalette(presetPalette(preset))}>
              <span className="mr-1 inline-block h-3 w-3 rounded-full border align-middle" style={{ backgroundColor: preset.primary }} aria-hidden />
              <span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ backgroundColor: preset.accent }} aria-hidden />
              {preset.name}
            </Chip>
          ))}
        </div>
      </div>

      {COLOR_ROWS.map((row) => (
        <ColorRow
          key={`${row.key}-${row.key === "surface" ? colors.surface : palette[row.key]}`}
          id={`theme-${row.key}`}
          label={row.label}
          hint={row.hint}
          swatches={row.swatches}
          value={row.key === "surface" ? colors.surface : palette[row.key]}
          disabled={busy}
          onPick={(hex) => savePalette({ ...palette, [row.key]: hex })}
        />
      ))}

      {warnings.map((w) => (
        <p key={w} className="text-sm text-amber-700" role="status">
          {w}
        </p>
      ))}

      <div>
        <p className="mb-2 text-sm font-semibold">Layout</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Layout">
          {LAYOUT_STYLES.map((style) => (
            <Chip key={style} on={layout === style} disabled={busy} onClick={() => selectLayout(style)}>
              {LAYOUT_STYLE_LABELS[style]}
            </Chip>
          ))}
        </div>
      </div>
      <SaveStatus error={error} saved={saved} />
    </Section>
  );
}

function ColorRow({
  id,
  label,
  hint,
  swatches,
  value,
  disabled,
  onPick,
}: {
  id: string;
  label: string;
  hint: string;
  swatches: readonly string[];
  value: string;
  disabled: boolean;
  onPick: (hex: string) => void;
}) {
  const [custom, setCustom] = useState(value.toUpperCase());
  const customHex = (custom.startsWith("#") ? custom : `#${custom}`).toUpperCase();
  const customValid = HEX_COLOR_PATTERN.test(customHex);

  return (
    <div className="space-y-2">
      <p className="text-sm">
        <span className="font-semibold">{label}</span> <span className="text-muted-foreground">{hint}</span>
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`${label} color`}>
        {swatches.map((hex) => {
          const on = value.toUpperCase() === hex;
          return (
            <button
              key={hex}
              type="button"
              title={hex}
              aria-label={`${label} ${hex}`}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => {
                setCustom(hex);
                onPick(hex);
              }}
              className={cn(
                "h-8 w-8 rounded-full border-2 p-0.5 disabled:opacity-50",
                on ? "border-primary ring-2 ring-primary/30" : "border-border"
              )}
            >
              <span className="block h-full w-full rounded-full border border-black/10" style={{ backgroundColor: hex }} />
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          aria-label={`Pick a custom ${label.toLowerCase()} color`}
          className="h-9 w-12 cursor-pointer rounded border border-input bg-background"
          value={customValid ? customHex.toLowerCase() : "#000000"}
          onChange={(e) => setCustom(e.target.value.toUpperCase())}
        />
        <label htmlFor={id} className="sr-only">
          {label} hex code
        </label>
        <input id={id} className={cn(inputClass, "w-28")} placeholder="#D96A3E" maxLength={7} value={custom} onChange={(e) => setCustom(e.target.value)} />
        <Button type="button" variant="outline" disabled={disabled || !customValid || customHex === value.toUpperCase()} onClick={() => onPick(customHex)}>
          Apply
        </Button>
      </div>
    </div>
  );
}
