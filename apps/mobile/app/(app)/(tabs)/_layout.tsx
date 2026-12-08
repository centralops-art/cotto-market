import { useQuery } from "@tanstack/react-query";
import { Tabs } from "expo-router/js-tabs";
import { useWindowDimensions } from "react-native";
import type { BottomTabBarButtonProps } from "expo-router/js-tabs";
import { supabase } from "../../../src/lib/supabase";
import { useAuth } from "../../../src/lib/auth-context";
import { AwningTabButton } from "../../../src/components/awning-tab-button";
import { tabLabelSize } from "../../../src/lib/tab-label-size";
import { useUnreadMessages } from "../../../src/lib/use-unread-messages";
import { useSideInsets } from "../../../src/lib/side-insets";

/** A hidden tab's button renders nothing, but the router still wraps it in a
 * `flex: 1` slot, which left an empty gap in the bar on wide screens (seen on
 * a foldable). Hiding the slot itself closes the gap (§63 group 7). */
function hiddenUnless(visible: boolean) {
  return visible ? undefined : { display: "none" as const };
}

/** Fixed per-screen so hiding a tab can't shift another tab's color at
 * runtime -- see awning-tab-button.tsx. */
function makeAwningButton(labelSize: number) {
  return function awningButton(cupColor: "red" | "cream", label: string, visible = true, badge = 0) {
    return (props: BottomTabBarButtonProps) => (
      <AwningTabButton {...props} cupColor={cupColor} label={label} labelSize={labelSize} visible={visible} badge={badge} />
    );
  };
}

export default function TabsLayout() {
  const { session } = useAuth();
  const { width } = useWindowDimensions();

  // Kitchen tab only shows for profiles that own an active vendor -- a
  // draft/pending/suspended vendor never receives orders, so the tab would
  // just be an empty, confusing screen.
  // Scoped query key (distinct from ["vendor", ...] used by account.tsx/use-vendor.ts,
  // which selects the full row) -- sharing a key across different `select()`
  // shapes previously caused a cache-collision bug in this codebase (see HANDOFF §9).
  const activeVendorQuery = useQuery({
    queryKey: ["vendor_status_for_tabs", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("id, status").eq("owner_profile_id", session!.user.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const showKitchenTab = activeVendorQuery.data?.status === "active";

  // Deliveries tab only shows once the vendor's delivery-partner application
  // has been approved. Embedded select through vendors -> vendor_delivery_profiles
  // (same nested-select idiom already used elsewhere, e.g. use-cart.ts's
  // menu_items(..., vendors(...))). Own query key, per this codebase's rule
  // that every distinct select() shape needs its own key.
  const deliveryStatusQuery = useQuery({
    queryKey: ["delivery_status_for_tabs", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendors")
        .select("id, vendor_delivery_profiles(status)")
        .eq("owner_profile_id", session!.user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const showDeliveriesTab = deliveryStatusQuery.data?.vendor_delivery_profiles?.status === "delivery_active";

  // Browse, Orders, Favorites, Cart and Account are always shown.
  const visibleTabs = 5 + (showKitchenTab ? 1 : 0) + (showDeliveriesTab ? 1 : 0);
  const awningButton = makeAwningButton(tabLabelSize(width, visibleTabs));
  const unread = useUnreadMessages();
  const sideInsets = useSideInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: "#5C3317", borderTopWidth: 0 },
        // At 768pt and wider (tablets, unfolded foldables) and on a phone on
        // its side, the router would switch to tablet-style tabs: label beside
        // the icon and, on iPhone landscape, a squashed short bar. Our awning
        // buttons draw their own label, so keep the regular phone layout
        // everywhere (§63 group 7).
        tabBarLabelPosition: "below-icon",
        sceneStyle: sideInsets,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Browse", tabBarButton: awningButton("red", "Browse") }} />
      <Tabs.Screen name="orders" options={{ title: "Orders", tabBarButton: awningButton("cream", "Orders", true, unread.tabs.orders) }} />
      <Tabs.Screen name="favorites" options={{ title: "Favorites", tabBarButton: awningButton("red", "Favorites") }} />
      <Tabs.Screen name="cart" options={{ title: "Cart", tabBarButton: awningButton("cream", "Cart") }} />
      <Tabs.Screen
        name="kitchen"
        options={{
          title: "Kitchen",
          tabBarButton: awningButton("red", "Kitchen", showKitchenTab, unread.tabs.kitchen),
          tabBarItemStyle: hiddenUnless(showKitchenTab),
        }}
      />
      <Tabs.Screen
        name="deliveries"
        options={{
          title: "Deliveries",
          tabBarButton: awningButton("cream", "Deliveries", showDeliveriesTab, unread.tabs.deliveries),
          tabBarItemStyle: hiddenUnless(showDeliveriesTab),
        }}
      />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarButton: awningButton("red", "Account") }} />
    </Tabs>
  );
}
