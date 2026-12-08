import { customizationSummary } from "@cotto/shared";
import { Text, View } from "react-native";

/** A dish's choices and note under its name (HANDOFF.md §63 group 5): cart,
 * kitchen order and tracking. Not on driver screens (founder: drivers only
 * need the item). Renders nothing when there are none. */
export function CustomizationLines({ customization, prominent = false }: { customization: unknown; prominent?: boolean }) {
  const lines = customizationSummary(customization);
  if (lines.length === 0) return null;
  return (
    <View className="gap-0.5 pl-3">
      {lines.map((line, i) => (
        <Text key={i} className={prominent ? "text-sm text-white/80" : "text-xs text-white/50"}>
          {line}
        </Text>
      ))}
    </View>
  );
}
