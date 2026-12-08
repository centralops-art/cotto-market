import { Text, View } from "react-native";

/** A kitchen's food tags as small chips (HANDOFF.md §63 group 2). Colors are
 * passed in so Browse and each storefront's palette can style them. */
export function FoodTagChips({
  tags,
  backgroundColor,
  textColor,
  max,
}: {
  tags: string[] | null | undefined;
  backgroundColor: string;
  textColor: string;
  /** Show at most this many, then "+N". */
  max?: number;
}) {
  if (!tags || tags.length === 0) return null;
  const shown = max ? tags.slice(0, max) : tags;
  const more = tags.length - shown.length;
  return (
    <View className="flex-row flex-wrap gap-1.5" accessibilityLabel={`Food: ${tags.join(", ")}`}>
      {shown.map((tag) => (
        <View key={tag} className="rounded-full px-2 py-0.5" style={{ backgroundColor }}>
          <Text className="text-xs" style={{ color: textColor }}>
            {tag}
          </Text>
        </View>
      ))}
      {more > 0 && (
        <View className="rounded-full px-2 py-0.5" style={{ backgroundColor }}>
          <Text className="text-xs" style={{ color: textColor }}>
            +{more}
          </Text>
        </View>
      )}
    </View>
  );
}
