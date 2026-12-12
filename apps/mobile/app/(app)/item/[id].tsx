import {
  ALLERGEN_LABELS,
  defaultPicks,
  readOptionGroups,
  resolveCustomization,
  type Allergen,
  type OptionPick,
} from "@cotto/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";
import { useAuth } from "../../../src/lib/auth-context";
import { addToCart, useInvalidateCart, useOpenCart } from "../../../src/lib/use-cart";
import { CartButton } from "../../../src/components/cart-button";
import { StarRating } from "../../../src/components/star-rating";
import { TopBarButton } from "../../../src/components/top-bar-button";
import { OptionPicker } from "../../../src/features/item-options/option-picker";

export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const sideInsets = useSafeAreaInsets();
  // One photo per page: the screen minus the side padding a phone on its
  // side gets (§63 group 7); shorter on a sideways phone so the name and
  // price still show.
  const photoWidth = screenWidth - sideInsets.left - sideInsets.right;
  const photoHeight = Math.min(256, Math.round(screenHeight * 0.45));
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  // Choices (§63 group 5); null until the customer changes one = the dish's defaults.
  const [picks, setPicks] = useState<Record<string, OptionPick[]> | null>(null);
  const [note, setNote] = useState("");
  const cartQuery = useOpenCart();
  const invalidateCart = useInvalidateCart(cartQuery.data?.id);

  const itemQuery = useQuery({
    queryKey: ["item_detail", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("menu_items").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const favoriteQuery = useQuery({
    queryKey: ["favorite_item", id, profile?.id],
    enabled: !!id && !!profile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("favorites")
        .select("id")
        .eq("menu_item_id", id!)
        .eq("profile_id", profile!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const ratingQuery = useQuery({
    queryKey: ["item_rating_summary", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("review_items").select("rating").eq("menu_item_id", id!);
      if (error) throw error;
      const ratings = data.map((r) => r.rating);
      const average = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 0;
      return { average, count: ratings.length };
    },
  });

  const waitlistQuery = useQuery({
    queryKey: ["waitlist_entry", id, profile?.id],
    enabled: !!id && !!profile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("waitlist_entries")
        .select("id")
        .eq("menu_item_id", id!)
        .eq("profile_id", profile!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const toggleFavorite = useMutation({
    mutationFn: async () => {
      if (!profile || !id) return;
      if (favoriteQuery.data) {
        await supabase.from("favorites").delete().eq("id", favoriteQuery.data.id);
      } else {
        await supabase.from("favorites").insert({ profile_id: profile.id, menu_item_id: id });
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["favorite_item", id, profile?.id] }),
  });

  const joinWaitlist = useMutation({
    mutationFn: async () => {
      if (!profile || !id) return;
      const { error } = await supabase.from("waitlist_entries").insert({ profile_id: profile.id, menu_item_id: id });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["waitlist_entry", id, profile?.id] }),
  });

  const addItem = useMutation({
    mutationFn: async () => {
      if (!id || !itemQuery.data || !cartQuery.data) return;
      const groups = readOptionGroups(itemQuery.data.option_groups);
      await addToCart(cartQuery.data.id, itemQuery.data.vendor_id, id, quantity, {
        v: 1,
        groups: picks ?? defaultPicks(groups),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
    },
    onSuccess: () => {
      invalidateCart();
      setAdded(true);
      setQuantity(1);
    },
  });

  if (itemQuery.isLoading || !itemQuery.data) {
    return (
      <View className="flex-1 items-center justify-center bg-cotto-dark">
        <ActivityIndicator color="#D96A3E" />
      </View>
    );
  }

  const item = itemQuery.data;
  const allergens = item.allergens as Allergen[];
  const optionGroups = readOptionGroups(item.option_groups);
  const currentPicks = picks ?? defaultPicks(optionGroups);
  // Same rules the database applies when the line is saved.
  let unitCents = item.price_cents;
  let choiceProblem: string | null = null;
  try {
    unitCents += resolveCustomization(optionGroups, item.allow_special_instructions, {
      v: 1,
      groups: currentPicks,
      note,
    }).upcharge_cents;
  } catch (err) {
    choiceProblem = (err as Error).message;
  }

  return (
    <ScrollView className="flex-1 bg-cotto-dark" contentContainerStyle={{ paddingBottom: 48 }}>
      <View className="flex-row items-center justify-between gap-3 px-6 pt-14">
        <TopBarButton icon="back" label="Back" accessibilityLabel="Back" onPress={() => router.back()} />
        <View className="shrink flex-row flex-wrap items-center justify-end gap-2">
          <CartButton />
          <TopBarButton
            icon={favoriteQuery.data ? "star" : "star-outline"}
            label={favoriteQuery.data ? "Favorited" : "Favorite"}
            color={favoriteQuery.data ? "#D96A3E" : undefined}
            disabled={!profile || toggleFavorite.isPending}
            onPress={() => toggleFavorite.mutate()}
          />
        </View>
      </View>

      {item.image_urls.length > 0 && (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} className="mt-4">
          {item.image_urls.map((url) => (
            <Image key={url} source={{ uri: url }} style={{ width: photoWidth, height: photoHeight }} resizeMode="cover" />
          ))}
        </ScrollView>
      )}

      <View className="gap-2 px-6 pt-4">
        <View className="flex-row items-center gap-2">
          <Text className="shrink text-2xl font-bold text-white">{item.name}</Text>
          {item.is_sold_out && (
            <View className="rounded-full bg-red-500/30 px-2 py-0.5">
              <Text className="text-xs text-red-200">Sold out</Text>
            </View>
          )}
        </View>
        <Text className="text-lg text-cotto-accent">${(item.price_cents / 100).toFixed(2)}</Text>
        {ratingQuery.data && ratingQuery.data.count > 0 && (
          <View className="flex-row items-center gap-2">
            <StarRating value={Math.round(ratingQuery.data.average)} size="sm" />
            <Text className="text-sm text-white/60">
              {ratingQuery.data.average.toFixed(1)} ({ratingQuery.data.count} review{ratingQuery.data.count === 1 ? "" : "s"})
            </Text>
          </View>
        )}

        {item.description && <Text className="mt-2 text-white/80">{item.description}</Text>}
        {item.ingredients && (
          <View className="mt-2">
            <Text className="font-semibold text-white/80">Ingredients</Text>
            <Text className="text-white/60">{item.ingredients}</Text>
          </View>
        )}
        {allergens.length > 0 && (
          <View className="mt-2">
            <Text className="font-semibold text-white/80">Contains</Text>
            <Text className="text-white/60">{allergens.map((a) => ALLERGEN_LABELS[a]).join(", ")}</Text>
          </View>
        )}

        {item.is_sold_out ? (
          <Pressable
            className="mt-6 items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
            disabled={!profile || joinWaitlist.isPending || !!waitlistQuery.data}
            onPress={() => joinWaitlist.mutate()}
          >
            <Text className="font-semibold text-white">
              {waitlistQuery.data ? "You're on the waitlist" : "Notify me when back"}
            </Text>
          </Pressable>
        ) : (
          <View className="mt-6 gap-3">
            {(optionGroups.length > 0 || item.allow_special_instructions) && (
              <OptionPicker
                groups={optionGroups}
                picks={currentPicks}
                onChange={(next) => {
                  setPicks(next);
                  setAdded(false);
                }}
                allowNote={item.allow_special_instructions}
                note={note}
                onNoteChange={setNote}
              />
            )}
            <View className="flex-row items-center justify-center gap-4">
              <Pressable
                className="h-10 w-10 items-center justify-center rounded-full bg-white/10"
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                <Text className="text-lg text-white">-</Text>
              </Pressable>
              <Text className="w-8 text-center text-lg text-white">{quantity}</Text>
              <Pressable
                className="h-10 w-10 items-center justify-center rounded-full bg-white/10"
                onPress={() => setQuantity((q) => q + 1)}
              >
                <Text className="text-lg text-white">+</Text>
              </Pressable>
            </View>
            <Pressable
              className="items-center rounded-lg bg-cotto-accent py-3 disabled:opacity-50"
              disabled={addItem.isPending || !cartQuery.data || !!choiceProblem}
              onPress={() => {
                setAdded(false);
                addItem.mutate();
              }}
            >
              {addItem.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text className="font-semibold text-white">Add to cart · ${((unitCents * quantity) / 100).toFixed(2)}</Text>
              )}
            </Pressable>
            {choiceProblem && <Text className="text-center text-white/60">{choiceProblem}</Text>}
            {addItem.error && <Text className="text-center text-red-400">{(addItem.error as Error).message}</Text>}
            {added && <Text className="text-center text-cotto-accent">Added to cart</Text>}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
