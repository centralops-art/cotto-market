import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";

interface Props {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Text and border colour, e.g. a kitchen's accent when favorited. */
  color?: string;
  /** Extra content after the label, such as the cart count badge. */
  children?: ReactNode;
  className?: string;
  accessibilityLabel?: string;
}

/** Outlined pill used for the top-of-screen buttons (Back, Cart, Share,
 * Favorite) so they read as buttons, not plain text. In a column layout pass
 * className="self-start" so it doesn't stretch to the full width. */
export function TopBarButton({ label, onPress, disabled, color, children, className, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={6}
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 active:opacity-60 ${disabled ? "opacity-50" : ""} ${className ?? ""}`}
      style={{ borderColor: color ?? "rgba(255,255,255,0.35)" }}
    >
      <Text style={{ color: color ?? "rgba(255,255,255,0.85)" }}>{label}</Text>
      {children}
    </Pressable>
  );
}
