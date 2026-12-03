import { useQuery } from "@tanstack/react-query";
import { invokeFunction } from "../../lib/invoke-function";

export interface QuotedBundle {
  /** Billing order, farthest kitchen first. */
  vendorIds: string[];
  routeMiles: number;
  firstStopDirectMiles: number;
  baseDeliveryFeeCents: number;
  distanceFeeCents: number;
  stopFeesCents: number;
  deliveryFeeCents: number;
  /** What the same kitchens would cost as separate deliveries. */
  separateDeliveryFeeCents: number;
}

export interface BundleQuote {
  maxRouteMiles: number;
  kitchens: Record<string, { directMiles: number; singleDeliveryFeeCents: number }>;
  bundles: QuotedBundle[];
  /** Kitchens left over: alone, too far to share a route, or in another region. */
  singles: string[];
  /** Why each single is on its own (HANDOFF §50). Missing on servers before step 2. */
  singleReasons?: Record<string, "route_too_long" | "different_region" | "alone">;
}

/** checkout-quote-bundle for one delivery time's bundled kitchens (cart order). */
export function useBundleQuote(args: {
  cartId: string | undefined;
  vendorIds: string[];
  windowAt: Date | null;
  address: { line1: string; city: string; state: string; zip: string; lat: number; lng: number } | null;
}) {
  const { cartId, vendorIds, windowAt, address } = args;
  return useQuery({
    queryKey: ["bundle_quote", cartId, vendorIds.join(","), windowAt?.toISOString(), address?.lat, address?.lng],
    enabled: !!cartId && vendorIds.length >= 2 && !!windowAt && !!address,
    staleTime: 60_000,
    retry: false,
    queryFn: () =>
      invokeFunction<BundleQuote>("checkout-quote-bundle", {
        cartId,
        vendorIds,
        windowAt: windowAt!.toISOString(),
        deliveryAddress: address,
      }),
  });
}
