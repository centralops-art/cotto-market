import { Text, View } from "react-native";

/** "New message" marker on an order or delivery row with an unread message
 * for the signed-in user (HANDOFF.md §58 group 5, useUnreadMessages). */
export function NewMessageTag() {
  return (
    <View className="flex-row items-center gap-1.5 self-start rounded-full bg-cotto-accent px-2.5 py-0.5" accessibilityLabel="New message">
      <View className="h-1.5 w-1.5 rounded-full bg-white" />
      <Text className="text-xs font-semibold text-white">New message</Text>
    </View>
  );
}
