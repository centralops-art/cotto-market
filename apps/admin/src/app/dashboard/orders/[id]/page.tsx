import { customizationSummary, deliveryAddressText } from "@cotto/shared";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { canAccessOrder, canRefundOrder, requireAdmin } from "@/lib/require-admin";
import { StatusBadge } from "@/components/ui/badge";
import { OrderActions } from "./order-actions";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  const { id } = await params;
  if (!(await canAccessOrder(admin, id))) notFound();
  const { data: order } = await admin.service.from("orders").select("*").eq("id", id).single();
  if (!order) notFound();

  const { data: customerAuth } = await admin.service.auth.admin.getUserById(order.customer_profile_id);

  const { data: suborders } = await admin.service
    .from("vendor_suborders")
    .select("*, vendors(storefront_name), order_items(*), delivery_claims(released_at, driver_display_name, vendors(storefront_name))")
    .eq("order_id", id)
    .order("created_at");

  // Bundled delivery (HANDOFF.md §40): every kitchen in the bundle is its own
  // order; the delivery fee, payment and driver payout live on the bundle.
  const bundleId = suborders?.find((s) => s.delivery_bundle_id)?.delivery_bundle_id ?? null;
  const bundle = bundleId
    ? (await admin.service.from("delivery_bundles").select("*").eq("id", bundleId).single()).data
    : null;
  const bundleStops = bundle
    ? (
        await admin.service
          .from("vendor_suborders")
          .select("id, order_id, status, bundle_stop_index, vendors(storefront_name)")
          .eq("delivery_bundle_id", bundle.id)
          .order("bundle_stop_index")
      ).data ?? []
    : [];
  // The bundle's other kitchens can be outside this admin's area: named, not linked.
  const stopOrderIds = bundleStops.map((s) => s.order_id);
  const { data: openableOrders } = stopOrderIds.length
    ? await admin.service.rpc("admin_scoped_orders", admin.scope).select("id").in("id", stopOrderIds)
    : { data: [] };
  const openable = new Set((openableOrders ?? []).map((o) => o.id));
  const canRefund = await canRefundOrder(admin, id);
  const bundleClaim = bundle
    ? (
        await admin.service
          .from("delivery_bundle_claims")
          .select("driver_display_name, driver_payout_cents, cotto_delivery_fee_cents, stripe_transfer_id, vendors(storefront_name)")
          .eq("delivery_bundle_id", bundle.id)
          .is("released_at", null)
          .maybeSingle()
      ).data
    : null;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/orders" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to orders
      </Link>

      <div className="mt-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">${(order.total_cents / 100).toFixed(2)}</h1>
        <StatusBadge status={order.status} />
      </div>

      <dl className="mt-6 grid grid-cols-[140px_1fr] gap-y-2 text-sm">
        <dt className="text-muted-foreground">Customer</dt>
        <dd>{customerAuth?.user?.email ?? "--"}</dd>
        <dt className="text-muted-foreground">Placed</dt>
        <dd>{new Date(order.created_at).toLocaleString()}</dd>
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd>${(order.subtotal_cents / 100).toFixed(2)}</dd>
        <dt className="text-muted-foreground">Delivery fee</dt>
        <dd>${(order.delivery_fee_cents / 100).toFixed(2)}</dd>
        <dt className="text-muted-foreground">Tax</dt>
        <dd>${(order.tax_cents / 100).toFixed(2)}</dd>
        <dt className="text-muted-foreground">Platform fee</dt>
        <dd>${(order.platform_fee_cents / 100).toFixed(2)}</dd>
        <dt className="text-muted-foreground">Payment Intent</dt>
        <dd className="truncate">{order.payment_intent_id ?? "--"}</dd>
      </dl>

      <div className="mt-6 flex flex-col gap-4">
        {suborders?.map((suborder) => (
          <div key={suborder.id} className="rounded-lg border border-border p-4">
            <div className="flex items-center justify-between">
              <p className="font-medium">
                {(suborder.vendors as unknown as { storefront_name: string })?.storefront_name ?? "Vendor"}
              </p>
              <StatusBadge status={suborder.status} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {suborder.fulfillment === "pickup"
                ? `Pickup at ${suborder.pickup_at ? new Date(suborder.pickup_at).toLocaleString() : "--"}`
                : `Delivery to ${deliveryAddressText(suborder.delivery_address, { full: true }) || "--"}, ${
                    suborder.delivery_window_at ? `ready by ${new Date(suborder.delivery_window_at).toLocaleString()}` : "ASAP"
                  }`}
            </p>
            {(() => {
              // Active (or completed -- never released) claim. A family
              // driver (migration 0060) shows by name; otherwise the
              // claiming storefront's owner delivered.
              const claim = (
                suborder.delivery_claims as unknown as {
                  released_at: string | null;
                  driver_display_name: string | null;
                  vendors: { storefront_name: string } | null;
                }[]
              )?.find((c) => !c.released_at);
              if (!claim) return null;
              const storefront = claim.vendors?.storefront_name ?? "a vendor";
              return (
                <p className="text-sm text-muted-foreground">
                  Driver:{" "}
                  {claim.driver_display_name ? `${claim.driver_display_name} (family driver for ${storefront})` : `owner of ${storefront}`}
                </p>
              );
            })()}
            <ul className="mt-2 text-sm">
              {(
                suborder.order_items as { name_snapshot: string; quantity: number; unit_price_cents: number; customization: unknown }[]
              )?.map((item, i) => (
                <li key={i}>
                  <div className="flex justify-between">
                    <span>
                      {item.quantity}&times; {item.name_snapshot}
                    </span>
                    <span>${((item.unit_price_cents * item.quantity) / 100).toFixed(2)}</span>
                  </div>
                  {customizationSummary(item.customization).map((line, j) => (
                    <p key={j} className="pl-4 text-xs text-muted-foreground">
                      {line}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {bundle && (
        <section className="mt-6 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Bundled delivery</h2>
            <StatusBadge status={bundle.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {bundleStops.length} kitchens, food ready by {new Date(bundle.delivery_window_at).toLocaleString()}. This
            order&apos;s delivery fee is $0; the bundle&apos;s fee is below.
          </p>
          <ol className="mt-3 flex flex-col gap-1 text-sm">
            {bundleStops.map((stop) => (
              <li key={stop.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 flex-1 truncate">
                  {stop.bundle_stop_index}.{" "}
                  {stop.order_id === order.id ? (
                    <strong>{(stop.vendors as unknown as { storefront_name: string } | null)?.storefront_name ?? "Vendor"}</strong>
                  ) : !openable.has(stop.order_id) ? (
                    ((stop.vendors as unknown as { storefront_name: string } | null)?.storefront_name ?? "Vendor")
                  ) : (
                    <Link href={`/dashboard/orders/${stop.order_id}`} className="hover:underline">
                      {(stop.vendors as unknown as { storefront_name: string } | null)?.storefront_name ?? "Vendor"}
                    </Link>
                  )}
                </span>
                <StatusBadge status={stop.status} />
              </li>
            ))}
          </ol>
          <dl className="mt-4 grid grid-cols-[180px_1fr] gap-y-1 text-sm">
            <dt className="text-muted-foreground">Route</dt>
            <dd>
              {Number(bundle.route_miles).toFixed(1)} mi (farthest kitchen direct: {Number(bundle.first_stop_direct_miles).toFixed(1)} mi;
              limit {Number(bundle.max_bundle_route_miles)} mi)
            </dd>
            <dt className="text-muted-foreground">Base fee</dt>
            <dd>${(bundle.base_delivery_fee_cents / 100).toFixed(2)}</dd>
            <dt className="text-muted-foreground">Distance fee</dt>
            <dd>
              ${(bundle.distance_fee_cents / 100).toFixed(2)} (${(bundle.per_mile_fee_cents / 100).toFixed(2)}/mi,{" "}
              {Number(bundle.free_delivery_miles)} free mi on the farthest kitchen only)
            </dd>
            <dt className="text-muted-foreground">Stop fees</dt>
            <dd>
              ${(bundle.stop_fees_cents / 100).toFixed(2)} (${(bundle.stop_fee_cents / 100).toFixed(2)} per stop after the first)
            </dd>
            <dt className="text-muted-foreground">Bundle delivery fee</dt>
            <dd className="font-medium">${(bundle.delivery_fee_cents / 100).toFixed(2)}</dd>
            <dt className="text-muted-foreground">Charged / refunded</dt>
            <dd>
              {bundle.charged_delivery_fee_cents == null ? "--" : `$${(bundle.charged_delivery_fee_cents / 100).toFixed(2)}`} / $
              {(bundle.refunded_delivery_fee_cents / 100).toFixed(2)}
            </dd>
            <dt className="text-muted-foreground">Delivery Payment Intent</dt>
            <dd className="truncate">{bundle.delivery_payment_intent_id ?? "--"}</dd>
            <dt className="text-muted-foreground">Driver</dt>
            <dd>
              {bundleClaim
                ? `${bundleClaim.driver_display_name ?? `owner of ${(bundleClaim.vendors as unknown as { storefront_name: string } | null)?.storefront_name ?? "a vendor"}`}, payout $${(
                    bundleClaim.driver_payout_cents / 100
                  ).toFixed(2)} (Cotto $${(bundleClaim.cotto_delivery_fee_cents / 100).toFixed(2)})${
                    bundleClaim.stripe_transfer_id ? ", paid" : ""
                  }`
                : "Not claimed"}
            </dd>
          </dl>
        </section>
      )}

      {canRefund ? (
        <OrderActions orderId={order.id} status={order.status} totalCents={order.total_cents} />
      ) : (
        <p className="mt-6 border-t border-border pt-6 text-sm text-muted-foreground">
          This order includes a kitchen outside your area. Ask a Global Admin if it needs a refund.
        </p>
      )}
    </main>
  );
}
