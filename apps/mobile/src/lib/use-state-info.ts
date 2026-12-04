import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";

export interface StateInfo {
  code: string;
  name: string;
  isOpen: boolean;
}

/**
 * A US state's name and whether Cotto is open to kitchens there (the
 * `states` table, 0077; readable by everyone). Null while loading, for an
 * empty code, or a code that isn't a state. HANDOFF §54 B step 5.
 */
export function useStateInfo(code: string | null | undefined): StateInfo | null {
  const normalized = (code ?? "").trim().toUpperCase();
  const query = useQuery({
    queryKey: ["state_info", normalized],
    enabled: /^[A-Z]{2}$/.test(normalized),
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("states").select("code, name, is_open").eq("code", normalized).maybeSingle();
      if (error) throw error;
      return data ? { code: data.code, name: data.name, isOpen: data.is_open } : null;
    },
  });
  return query.data ?? null;
}

/** Why a kitchen is waitlisted: its state isn't open, or its ZIP isn't served. */
export function waitlistReason(state: StateInfo | null, zip: string | null | undefined) {
  if (state && !state.isOpen) {
    return {
      title: `Cotto isn't open to kitchens in ${state.name} yet`,
      where: state.name,
    };
  }
  return { title: zip ? `Cotto isn't in ZIP ${zip} yet` : "Cotto isn't in your area yet", where: "your area" };
}
