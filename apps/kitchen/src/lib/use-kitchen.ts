"use client";

import type { Database } from "@cotto/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { supabase } from "./supabase";

type VendorUpdate = Database["public"]["Tables"]["vendors"]["Update"];

/** The signed-in cook's own kitchen, same source as the app's useVendor():
 * my_vendor() returns the caller's full row (street address included, §44),
 * or nothing if this account has no kitchen. */
export function useKitchen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["kitchen", session?.user.id];

  const query = useQuery({
    queryKey,
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_vendor").maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  async function patchKitchen(patch: VendorUpdate) {
    if (!query.data) return;
    const { error } = await supabase.from("vendors").update(patch).eq("id", query.data.id);
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey });
  }

  return { ...query, patchKitchen };
}
