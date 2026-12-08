import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";

/**
 * The note under a delivery checkout saying how much of the delivery fee goes
 * to the driver. Reads each kitchen's region's CURRENT
 * `delivery_payout_split_pct` (the driver's share); the actual split is
 * locked in when a driver claims the job, so the note says "currently".
 * Returns null when there's no share to show, or when the kitchens' regions
 * disagree (a bundle never should; better to say nothing than guess).
 */
export function driverShareNote(sharePcts: (number | null | undefined)[]): string | null {
  const known = sharePcts.filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  if (known.length === 0 || known.length !== sharePcts.length) return null;
  const pct = known[0]!;
  if (known.some((p) => p !== pct) || pct <= 0 || pct > 100) return null;
  const shown = Number.isInteger(pct) ? String(pct) : String(Math.round(pct * 10) / 10);
  return `${shown}% of the delivery fee currently goes to your driver. The retail delivery fee, if any, isn't part of it.`;
}

/** Live driver share for the given kitchens (one query, cached per set). */
export function useDriverShareNote(vendorIds: string[], enabled: boolean): string | null {
  const ids = [...new Set(vendorIds)].sort();
  const query = useQuery({
    queryKey: ["driver_share_pct", ids],
    enabled: enabled && ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("id, regions(delivery_payout_split_pct)").in("id", ids);
      if (error) throw error;
      return data ?? [];
    },
  });
  if (!query.data || query.data.length !== ids.length) return null;
  return driverShareNote(query.data.map((v) => v.regions?.delivery_payout_split_pct));
}
