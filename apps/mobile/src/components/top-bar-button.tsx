import Ionicons from "@expo/vector-icons/Ionicons";
import { withAlpha } from "@cotto/shared";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";

/** Icons a top-bar button can lead with. Drawn as icons, not text
 * characters: Android's font set the old "←" low in the pill. */
export type TopBarIcon = "back" | "star" | "star-outline";

const ICON_NAMES: Record<TopBarIcon, keyof typeof Ionicons.glyphMap> = {
  back: "arrow-back",
  star: "star",
  "star-outline": "star-outline",
};

interface Props {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Text and border colour, e.g. a kitchen's accent when favorited. */
  color?: string;
  /** Normal text and border colour; defaults to white for the app's dark
   * screens. A storefront passes its own text colour (§61 group B). */
  tint?: string;
  /** Icon drawn before the label, centred with it. */
  icon?: TopBarIcon;
  /** Extra content after the label, such as the cart count badge. */
  children?: ReactNode;
  className?: string;
  accessibilityLabel?: string;
}

/** Outlined pill used for the top-of-screen buttons (Back, Cart, Share,
 * Favorite) so they read as buttons, not plain text. In a column layout pass
 * className="self-start" so it doesn't stretch to the full width. */
export function TopBarButton({ label, onPress, disabled, color, tint, icon, children, className, accessibilityLabel }: Props) {
  const textColor = color ?? (tint ? withAlpha(tint, 0.85) : "rgba(255,255,255,0.85)");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={6}
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 active:opacity-60 ${disabled ? "opacity-50" : ""} ${className ?? ""}`}
      style={{ borderColor: color ?? (tint ? withAlpha(tint, 0.35) : "rgba(255,255,255,0.35)") }}
    >
      {icon && <Ionicons name={ICON_NAMES[icon]} size={17} color={textColor} />}
      {/* includeFontPadding off so Android centres the label like iOS does. */}
      <Text style={{ color: textColor, includeFontPadding: false, textAlignVertical: "center", lineHeight: 20 }}>{label}</Text>
      {children}
    </Pressable>
  );
}
