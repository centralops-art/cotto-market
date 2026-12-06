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
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";

interface Props {
  themePalette: unknown;
  layoutStyle: LayoutStyle;
  onSaveTheme: (palette: ThemePalette) => Promise<void>;
  onSaveLayout: (layout: LayoutStyle) => Promise<void>;
}

type ColorKey = "primary" | "surface" | "accent";

const COLOR_ROWS: { key: ColorKey; label: string; hint: string; swatches: readonly string[] }[] = [
  { key: "primary", label: "Background", hint: "The page behind everything.", swatches: BACKGROUND_SWATCHES },
  { key: "surface", label: "Cards", hint: "Dish cards and boxes.", swatches: SURFACE_SWATCHES },
  { key: "accent", label: "Accent", hint: "Prices, links and buttons.", swatches: ACCENT_SWATCHES },
];

function samePalette(a: ThemePalette, b: ThemePalette) {
  return a.primary === b.primary && a.accent === b.accent && (a.surface ?? null) === (b.surface ?? null);
}

/** Storefront colors (HANDOFF.md §61 group B): presets, then the background,
 * card and accent colors one by one. Text color follows the background, so
 * it isn't a choice. Every change saves right away. */
export function ThemeLayoutSection({ themePalette, layoutStyle, onSaveTheme, onSaveLayout }: Props) {
  const [palette, setPalette] = useState<ThemePalette>(() => parseThemePalette(themePalette));
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);
  const [layout, setLayout] = useState<LayoutStyle>(layoutStyle);
  const [savingLayout, setSavingLayout] = useState(false);

  const colors = storefrontColors(palette);
  const warnings = paletteWarnings(palette);

  async function savePalette(next: ThemePalette) {
    const previous = palette;
    setPalette(next);
    setThemeError(null);
    setSavingTheme(true);
    try {
      await onSaveTheme(next);
    } catch (err) {
      setPalette(previous);
      setThemeError((err as Error).message);
    } finally {
      setSavingTheme(false);
    }
  }

  async function selectLayout(next: LayoutStyle) {
    setLayout(next);
    setSavingLayout(true);
    try {
      await onSaveLayout(next);
    } finally {
      setSavingLayout(false);
    }
  }

  return (
    <View className="gap-3 border-b border-white/10 pb-6">
      <View className="flex-row items-center gap-2">
        <Text className="text-lg font-bold text-white">Theme</Text>
        {savingTheme && <ActivityIndicator color="#D96A3E" size="small" />}
      </View>

      {/* A small sample of the storefront in the chosen colors. */}
      <View className="gap-2 rounded-lg p-3" style={{ backgroundColor: colors.background }} accessibilityLabel="Color preview">
        <Text className="text-base font-bold" style={{ color: colors.text }}>
          Your kitchen
        </Text>
        <View className="rounded-md p-3" style={{ backgroundColor: colors.surface }}>
          <Text className="font-semibold" style={{ color: colors.surfaceText }}>
            Sample dish
          </Text>
          <Text style={{ color: colors.surfaceTextMuted }}>Fresh and local</Text>
          <Text style={{ color: colors.accent }}>$12.00</Text>
        </View>
        <Text style={{ color: colors.accent }}>Directions</Text>
      </View>

      <Text className="text-white/70">Presets</Text>
      <View className="flex-row flex-wrap gap-2">
        {THEME_PRESETS.map((preset) => {
          const on = samePalette(palette, presetPalette(preset));
          return (
            <Pressable
              key={preset.name}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              disabled={savingTheme}
              className={`flex-row items-center gap-2 rounded-full border px-3 py-2 ${on ? "border-cotto-accent" : "border-white/20"}`}
              onPress={() => void savePalette(presetPalette(preset))}
            >
              <View className="h-4 w-4 rounded-full border border-white/30" style={{ backgroundColor: preset.primary }} />
              <View className="-ml-3 h-4 w-4 rounded-full" style={{ backgroundColor: preset.accent }} />
              <Text className="text-white/80">{preset.name}</Text>
            </Pressable>
          );
        })}
      </View>

      {COLOR_ROWS.map((row) => (
        <ColorRow
          key={row.key}
          label={row.label}
          hint={row.hint}
          swatches={row.swatches}
          value={row.key === "surface" ? colors.surface : palette[row.key]}
          disabled={savingTheme}
          onPick={(hex) => void savePalette({ ...palette, [row.key]: hex })}
        />
      ))}

      {warnings.map((w) => (
        <Text key={w} className="text-sm text-yellow-300">
          {w}
        </Text>
      ))}
      {themeError && <Text className="text-red-400">{themeError}</Text>}

      <Text className="mt-4 text-lg font-bold text-white">Layout</Text>
      <View className="flex-row flex-wrap gap-2">
        {LAYOUT_STYLES.map((style) => (
          <Pressable
            key={style}
            className={`rounded-full border px-3 py-2 ${layout === style ? "border-cotto-accent bg-cotto-accent/20" : "border-white/20"}`}
            disabled={savingLayout}
            onPress={() => selectLayout(style)}
          >
            <Text className={layout === style ? "text-cotto-accent" : "text-white/70"}>{LAYOUT_STYLE_LABELS[style]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ColorRow({
  label,
  hint,
  swatches,
  value,
  disabled,
  onPick,
}: {
  label: string;
  hint: string;
  swatches: readonly string[];
  value: string;
  disabled: boolean;
  onPick: (hex: string) => void;
}) {
  const [custom, setCustom] = useState("");
  const customHex = custom.startsWith("#") ? custom.toUpperCase() : `#${custom.toUpperCase()}`;
  const customValid = HEX_COLOR_PATTERN.test(customHex);

  return (
    <View className="mt-2 gap-2">
      <View className="flex-row items-baseline gap-2">
        <Text className="font-semibold text-white">{label}</Text>
        <Text className="flex-1 text-sm text-white/50">{hint}</Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {swatches.map((hex) => {
          const on = value.toUpperCase() === hex;
          return (
            <Pressable
              key={hex}
              accessibilityRole="button"
              accessibilityLabel={`${label} ${hex}`}
              accessibilityState={{ selected: on }}
              disabled={disabled}
              hitSlop={4}
              onPress={() => onPick(hex)}
              className={`h-9 w-9 items-center justify-center rounded-full border-2 ${on ? "border-cotto-accent" : "border-white/20"}`}
            >
              <View className="h-7 w-7 rounded-full" style={{ backgroundColor: hex }} />
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row items-center gap-2">
        <Text className="text-sm text-white/60">Or a hex code</Text>
        <TextInput
          className="w-28 rounded-md bg-white/10 px-2 py-1 text-white"
          placeholder={value}
          placeholderTextColor="#9CA3AF"
          maxLength={7}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel={`${label} hex code`}
          value={custom}
          onChangeText={setCustom}
        />
        <Pressable
          className="rounded-md border border-white/20 px-3 py-1 disabled:opacity-50"
          disabled={disabled || !customValid}
          onPress={() => {
            onPick(customHex);
            setCustom("");
          }}
        >
          <Text className="text-white">Apply</Text>
        </Pressable>
      </View>
    </View>
  );
}
