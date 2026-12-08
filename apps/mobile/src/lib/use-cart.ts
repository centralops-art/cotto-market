import { customizationKey, type CustomizationInput, type Json } from "@cotto/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./auth-context";

/** Finds (or lazily creates) the customer's single open cart. */
export function useOpenCart() {
  const { profile } = useAuth();

  return useQuery({
    queryKey: ["cart", profile?.id],
    enabled: !!profile,
    queryFn: async () => {
      const { data: existing, error } = await supabase
        .from("carts")
        .select("*")
        .eq("profile_id", profile!.id)
        .eq("status", "open")
        .maybeSingle();
      if (error) throw error;
      if (existing) return existing;

      const { data: created, error: createError } = await supabase
        .from("carts")
        .insert({ profile_id: profile!.id, status: "open" })
        .select()
        .single();
      if (createError) throw createError;
      return created;
    },
  });
}

export function useCartItems(cartId: string | undefined) {
  return useQuery({
    queryKey: ["cart_items", cartId],
    enabled: !!cartId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cart_items")
        .select("*, menu_items(name, image_urls, vendor_id, vendors(storefront_name, hours, regions(time_zone)))")
        .eq("cart_id", cartId!)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

/** Read-only cart item count for nav badges -- unlike useOpenCart, never
 * creates a cart just because a screen rendered it. */
export function useCartBadgeCount() {
  const { profile } = useAuth();

  return useQuery({
    queryKey: ["cart_badge_count", profile?.id],
    enabled: !!profile,
    queryFn: async () => {
      const { data: cart } = await supabase
        .from("carts")
        .select("id")
        .eq("profile_id", profile!.id)
        .eq("status", "open")
        .maybeSingle();
      if (!cart) return 0;
      const { count, error } = await supabase
        .from("cart_items")
        .select("id", { count: "exact", head: true })
        .eq("cart_id", cart.id);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function useCartItemCount(cartId: string | undefined) {
  return useQuery({
    queryKey: ["cart_item_count", cartId],
    enabled: !!cartId,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("cart_items")
        .select("id", { count: "exact", head: true })
        .eq("cart_id", cartId!);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/**
 * Adds a dish to the cart. The same dish with the same choices and note adds
 * to that line's quantity; different choices get their own line (§63 group 5).
 * The database checks the choices and sets the price (0089); its message
 * comes back as the thrown error.
 */
export async function addToCart(
  cartId: string,
  vendorId: string,
  menuItemId: string,
  quantity: number,
  customization: CustomizationInput
) {
  const { data: lines, error: findError } = await supabase
    .from("cart_items")
    .select("id, quantity, customization")
    .eq("cart_id", cartId)
    .eq("menu_item_id", menuItemId);
  if (findError) throw findError;
  const key = customizationKey(customization);
  const existing = (lines ?? []).find((l) => customizationKey(l.customization) === key);

  if (existing) {
    const { error } = await supabase
      .from("cart_items")
      .update({ quantity: existing.quantity + quantity })
      .eq("id", existing.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("cart_items").insert({
      cart_id: cartId,
      vendor_id: vendorId,
      menu_item_id: menuItemId,
      // Set by the database from the menu and the choices.
      unit_price_cents: 0,
      quantity,
      customization: customization as unknown as NonNullable<Json>,
    });
    if (error) throw error;
  }
}

export function useInvalidateCart(cartId: string | undefined) {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const profileId = profile?.id;
  // Stable between renders, so screens can use it in effect dependencies.
  return useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["cart_items", cartId] });
    queryClient.invalidateQueries({ queryKey: ["cart_item_count", cartId] });
    queryClient.invalidateQueries({ queryKey: ["cart_badge_count", profileId] });
  }, [queryClient, cartId, profileId]);
}

/** Reloads every cart query, whatever cart it's for. Checkout removes a
 * kitchen's items on the server, so screens still showing them must reload
 * (a tab stays mounted, so it won't refetch on its own). */
export function useRefreshAllCarts() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ["cart", "cart_items", "cart_item_count", "cart_badge_count"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })
      )
    );
}

/** Deletes every item in the cart (used by the "Clear cart" action). */
export async function clearCart(cartId: string) {
  const { error } = await supabase.from("cart_items").delete().eq("cart_id", cartId);
  if (error) throw error;
}
