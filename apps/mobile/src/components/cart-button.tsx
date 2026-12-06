import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { useCartBadgeCount } from "../lib/use-cart";
import { TopBarButton } from "./top-bar-button";

/** Persistent cart shortcut for screens pushed outside the tab bar (vendor
 * storefront, item detail) where the bottom tabs -- and therefore the Cart
 * tab -- aren't reachable otherwise. */
export function CartButton({ tint }: { tint?: string } = {}) {
  const router = useRouter();
  const countQuery = useCartBadgeCount();
  const count = countQuery.data ?? 0;

  return (
    <TopBarButton
      label="Cart"
      tint={tint}
      accessibilityLabel={count > 0 ? `Cart, ${count} items` : "Cart"}
      onPress={() => router.push("/(app)/(tabs)/cart")}
    >
      {count > 0 && (
        <View className="min-w-[18px] items-center rounded-full bg-cotto-accent px-1.5 py-0.5">
          <Text className="text-xs font-semibold text-white">{count}</Text>
        </View>
      )}
    </TopBarButton>
  );
}
