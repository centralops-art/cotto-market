"use client";

import {
  HEX_COLOR_PATTERN,
  LAYOUT_STYLES,
  LAYOUT_STYLE_LABELS,
  THEME_PRESETS,
  themePaletteSchema,
  type LayoutStyle,
  type ThemePalette,
} from "@cotto/shared";
import { useState } from "react";
import { Button } from "@/components/button";
import { Chip, errorMessage, inputClass, SaveStatus, Section } from "@/components/form";
import { cn } from "@/lib/utils";

function coercePalette(value: unknown): ThemePalette {
  const parsed = themePaletteSchema.safeParse(value);
  return parsed.success ? parsed.data : { primary: THEME_PRESETS[0].primary, accent: THEME_PRESETS[0].accent };
}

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
  const [palette, setPalette] = useState<ThemePalette>(() => coercePalette(themePalette));
  const [customAccent, setCustomAccent] = useState(palette.accent);
  const [layout, setLayout] = useState<LayoutStyle>(layoutStyle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await fn();
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function applyPreset(preset: (typeof THEME_PRESETS)[number]) {
    const next = { primary: preset.primary, accent: preset.accent };
    setPalette(next);
    setCustomAccent(next.accent);
    void save(() => onSaveTheme(next));
  }

  function applyCustomAccent() {
    const parsed = themePaletteSchema.safeParse({ ...palette, accent: customAccent });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid color");
      return;
    }
    void save(async () => {
      await onSaveTheme(parsed.data);
      setPalette(parsed.data);
    });
  }

  function selectLayout(next: LayoutStyle) {
    setLayout(next);
    void save(() => onSaveLayout(next));
  }

  return (
    <Section id="theme" title="Theme & layout" description="Colors and how your menu is laid out on your storefront. Changes save right away.">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Theme">
        {THEME_PRESETS.map((preset) => (
          <Chip key={preset.name} on={palette.accent === preset.accent && palette.primary === preset.primary} disabled={busy} onClick={() => applyPreset(preset)}>
            <span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ backgroundColor: preset.accent }} aria-hidden />
            {preset.name}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="custom-accent" className="text-sm font-semibold">
          Custom accent
        </label>
        <input
          type="color"
          aria-label="Pick a custom accent color"
          className="h-9 w-12 cursor-pointer rounded border border-input bg-background"
          value={HEX_COLOR_PATTERN.test(customAccent) ? customAccent : "#000000"}
          onChange={(e) => setCustomAccent(e.target.value.toUpperCase())}
        />
        <input
          id="custom-accent"
          className={cn(inputClass, "w-28")}
          placeholder="#D96A3E"
          maxLength={7}
          value={customAccent}
          onChange={(e) => setCustomAccent(e.target.value)}
        />
        <Button type="button" variant="outline" disabled={busy || !HEX_COLOR_PATTERN.test(customAccent)} onClick={applyCustomAccent}>
          Apply
        </Button>
      </div>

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
