import { effectiveShowAddress, ALLERGEN_LABELS, parseThemePalette, storefrontColors, type Allergen } from "@cotto/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Image, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";
import { useVendor } from "../../../src/lib/use-vendor";
import { SocialLinksRow } from "../../../src/components/social-links-row";
import { KitchenAddress } from "../../../src/components/kitchen-address";
import { TopBarButton } from "../../../src/components/top-bar-button";
import { FoodTagChips } from "../../../src/components/food-tag-chips";

export default function StorefrontPreview() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data: vendor, isLoading: vendorLoading } = useVendor();
  const vendorId = vendor?.id;

  const categoriesQuery = useQuery({
    queryKey: ["menu_categories", vendorId],
    enabled: !!vendorId,
    queryFn: async () => {
      const { data, error } = await supabase.from("menu_categories").select("*").eq("vendor_id", vendorId!).order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  const itemsQuery = useQuery({
    // "published" (is_available only) vs. menu.tsx's "all" (editor sees
    // hidden items too) -- must stay distinct, see comment there.
    queryKey: ["menu_items", vendorId, "published"],
    enabled: !!vendorId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menu_items")
        .select("*")
        .eq("vendor_id", vendorId!)
        .eq("is_available", true)
        .is("deleted_at", null)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  if (vendorLoading || !vendor || categoriesQuery.isLoading || itemsQuery.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        <ActivityIndicator color="#D96A3E" />
      </View>
    );
  }

  // Text follows the background so a light theme stays readable (§61 group B).
  const colors = storefrontColors(parseThemePalette(vendor.theme_palette));
  const accent = colors.accent;
  const primary = colors.background;
  const isGrid = vendor.layout_style === "image_grid" || vendor.layout_style === "detail_grid";
  const isDetailed = vendor.layout_style === "detail_list" || vendor.layout_style === "detail_grid";

  return (
    <ScrollView style={{ backgroundColor: primary }} contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
      <View className="px-6 pt-14">
        <TopBarButton
          icon="back"
          label="Back to editor (preview only)"
          accessibilityLabel="Back to editor (preview only)"
          className="self-start"
          tint={colors.text}
          onPress={() => router.back()}
        />
      </View>

      <StatusBar style={colors.isLight ? "dark" : "light"} />
      {vendor.header_image_url && (
        <Image source={{ uri: vendor.header_image_url }} className="mt-4 h-40 w-full" resizeMode="cover" />
      )}

      <View className="gap-1 px-6 pt-4">
        <Text className="text-3xl font-bold" style={{ color: colors.text }}>
          {vendor.storefront_name}
        </Text>
        {vendor.tagline && <Text style={{ color: colors.textMuted, fontStyle: "italic" }}>{vendor.tagline}</Text>}
        <FoodTagChips tags={vendor.food_tags} backgroundColor={colors.surface} textColor={colors.surfaceTextMuted} />
        {/* What customers see: the address only if the cook shows it (§58 group 7). */}
        {vendor.address_line1 && effectiveShowAddress(vendor.show_address, vendor.vendor_types) && (
          <KitchenAddress
            address={{ address_line1: vendor.address_line1, address_line2: vendor.address_line2, city: vendor.city, state: vendor.state, zip: vendor.zip, lat: vendor.lat, lng: vendor.lng }}
            accent={accent}
            textColor={colors.textMuted}
          />
        )}
        <SocialLinksRow value={vendor.social_links} accent={accent} borderColor={colors.border} />
      </View>

      <View className={`mt-6 px-6 ${isGrid ? "flex-row flex-wrap gap-3" : "gap-3"}`}>
        {categoriesQuery.data?.map((category) => {
          const items = itemsQuery.data?.filter((i) => i.menu_category_id === category.id) ?? [];
          if (items.length === 0) return null;
          return (
            <View key={category.id} className={isGrid ? "w-full" : ""}>
              <Text className="mb-2 text-lg font-semibold" style={{ color: colors.text }}>
                {category.name}
              </Text>
              <View className={isGrid ? "flex-row flex-wrap gap-3" : "gap-3"}>
                {items.map((item) => (
                  <View
                    key={item.id}
                    className={isGrid ? "w-[47%] rounded-lg p-3" : "flex-row gap-3 rounded-lg p-3"}
                    style={{ backgroundColor: colors.surface }}
                  >
                    {item.image_urls[0] && (
                      <Image
                        source={{ uri: item.image_urls[0] }}
                        className={isGrid ? "mb-2 h-24 w-full rounded-md" : "h-16 w-16 rounded-md"}
                        resizeMode="cover"
                      />
                    )}
                    <View className="flex-1">
                      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                        <Text className="shrink font-semibold" style={{ color: colors.surfaceText }}>
                          {item.name}
                        </Text>
                        {item.is_sold_out && (
                          <View className="rounded-full bg-red-700 px-2 py-0.5">
                            <Text className="text-xs text-white">Sold out</Text>
                          </View>
                        )}
                      </View>
                      <Text style={{ color: accent }}>${(item.price_cents / 100).toFixed(2)}</Text>
                      {isDetailed && item.description && (
                        <Text className="mt-1 text-sm" style={{ color: colors.surfaceTextMuted }}>
                          {item.description}
                        </Text>
                      )}
                      {isDetailed && item.allergens.length > 0 && (
                        <Text className="mt-1 text-xs" style={{ color: colors.surfaceTextSubtle }}>
                          Contains: {(item.allergens as Allergen[]).map((a) => ALLERGEN_LABELS[a]).join(", ")}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          );
        })}

        {(itemsQuery.data ?? []).length === 0 && (
          <Text style={{ color: colors.textMuted }}>
            No published dishes yet. This is what customers would see right now — add items and mark them available
            from the Menu editor.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}
