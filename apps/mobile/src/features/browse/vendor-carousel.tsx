import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { FoodTagChips } from "../../components/food-tag-chips";
import { placeLabel } from "./location-filter";

// One side-scrolling Browse row (founder 2026-12-11). Cards are narrower than
// the screen so the previous and next cards peek in at the edges, and each
// swipe snaps the next card to the centre.

// Cream card palette, option A (§63 group 3): awning cream card, dark brown
// name, brown italic tagline, a darker cream city chip, red food-tag chips.
const CITY_CHIP_BG = "#E8D2A8";
const CARD_GAP = 12;
/** Share of the row a card takes; the rest shows the neighbours. */
const CARD_SHARE = 0.8;
/** Past this, tablets would get one huge card; show several instead. */
const MAX_CARD_WIDTH = 420;

export interface CarouselVendor {
  id: string;
  storefront_name: string;
  tagline: string | null;
  header_image_url: string | null;
  city: string | null;
  state: string | null;
  food_tags: string[] | null;
}

export function VendorCarousel<V extends CarouselVendor>({
  title,
  vendors,
  rowWidth,
  onOpen,
  onFirstSwipe,
}: {
  title: string;
  vendors: V[];
  /** Full width the row can use, edge to edge. */
  rowWidth: number;
  onOpen: (vendor: V) => void;
  onFirstSwipe?: () => void;
}) {
  const cardWidth = Math.min(Math.round(rowWidth * CARD_SHARE), MAX_CARD_WIDTH);
  // Side padding that puts the first (and every snapped) card in the centre.
  const sidePad = Math.max(CARD_GAP, (rowWidth - cardWidth) / 2);

  return (
    <View className="gap-2">
      <View className="flex-row items-baseline justify-between px-6">
        <Text accessibilityRole="header" className="text-lg font-bold text-white">
          {title}
        </Text>
        <Text className="text-sm text-white/50">{vendors.length}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={cardWidth + CARD_GAP}
        snapToAlignment="start"
        disableIntervalMomentum
        onScrollBeginDrag={onFirstSwipe}
        contentContainerStyle={{ paddingHorizontal: sidePad, gap: CARD_GAP }}
      >
        {vendors.map((vendor) => (
          // Option A, cream cards (founder 2026-12-07). Cards in a row
          // stretch to the tallest, so the row reads as one band.
          <Pressable
            key={vendor.id}
            style={{ width: cardWidth }}
            className="overflow-hidden rounded-xl bg-awning-cream"
            accessibilityRole="button"
            onPress={() => onOpen(vendor)}
          >
            {vendor.header_image_url && (
              <Image source={{ uri: vendor.header_image_url }} className="h-32 w-full" resizeMode="cover" />
            )}
            <View className="gap-1.5 p-3">
              <Text className="text-lg font-semibold text-cotto-dark">{vendor.storefront_name}</Text>
              {vendor.tagline && <Text className="text-sm italic text-awning-brown">{vendor.tagline}</Text>}
              <View className="flex-row flex-wrap gap-1.5">
                {placeLabel(vendor.city, vendor.state) && (
                  <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: CITY_CHIP_BG }}>
                    <Text className="text-xs text-awning-brown">{placeLabel(vendor.city, vendor.state)}</Text>
                  </View>
                )}
              </View>
              <FoodTagChips tags={vendor.food_tags} max={5} backgroundColor="#8B1A1A" textColor="#F5E6C8" />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
