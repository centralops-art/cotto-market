import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth-context";
import { supabase } from "./supabase";
import { orderSavedAddresses, type SavedAddress } from "./saved-address-order";

export * from "./saved-address-order";

const COLUMNS = "id, label, line1, line2, city, state, zip, lat, lng, instructions, is_default, last_used_at, created_at" as const;

/** The signed-in customer's saved addresses (0088, HANDOFF.md §63 group 4),
 * in suggestion order. Guests (anonymous sign-in) have none. */
export function useSavedAddresses() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id;
  const enabled = !!session && !session.user.is_anonymous;
  const queryKey = ["saved_addresses", userId];

  const query = useQuery({
    queryKey,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("customer_addresses").select(COLUMNS);
      if (error) throw error;
      return orderSavedAddresses((data ?? []) as SavedAddress[]);
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  async function add(a: Omit<SavedAddress, "id" | "is_default" | "last_used_at" | "created_at"> & { is_default?: boolean }) {
    const { data, error } = await supabase.from("customer_addresses").insert(a).select(COLUMNS).single();
    if (error) throw error;
    await refresh();
    return data as SavedAddress;
  }

  async function update(id: string, patch: Partial<Pick<SavedAddress, "label" | "line2" | "instructions" | "is_default">>) {
    const { error } = await supabase.from("customer_addresses").update(patch).eq("id", id);
    if (error) throw error;
    await refresh();
  }

  async function remove(id: string) {
    const { error } = await supabase.from("customer_addresses").delete().eq("id", id);
    if (error) throw error;
    await refresh();
  }

  return {
    enabled,
    addresses: query.data ?? [],
    isLoading: enabled && query.isLoading,
    defaultAddress: (query.data ?? []).find((a) => a.is_default) ?? null,
    add,
    update,
    remove,
    refresh,
  };
}

/** Best-effort: moves a saved address to the front of the suggestions. Called
 * when an order is checked out with it. */
export function markSavedAddressUsed(id: string | null | undefined) {
  if (!id) return;
  void supabase
    .from("customer_addresses")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", id)
    .then(() => undefined, () => undefined);
}
