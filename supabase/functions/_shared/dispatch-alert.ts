// "Delivery order with no active driver" email to the region's dispatch
// contacts (HANDOFF.md §58 group 6). Sent when a delivery order is paid and
// no delivery-active driver is on duty in the kitchen's region (the same rule
// delivery-zone-check shows the customer at checkout). Email only, no SMS
// (A2P campaign scope). Best-effort: never throws, failures go to audit_log.
//
// Called from finalizeDirectOrder, once per paid order. A bundle's stops are
// separate orders, so the bundle is alerted once (audit_log dedupe).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const NO_DRIVER_ALERT_ACTION = "dispatch_no_driver_alert";

export async function regionHasActiveDriver(service: SupabaseClient, regionId: string): Promise<boolean> {
  const { data, error } = await service
    .from("vendor_delivery_profiles")
    .select("id, vendors!inner(region_id)")
    .eq("status", "delivery_active")
    .eq("on_duty", true)
    .is("vendors.deleted_at", null)
    .eq("vendors.region_id", regionId)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

function formatInZone(iso: string | null, timeZone: string): string {
  if (!iso) return "as soon as possible";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

export async function alertDispatchIfNoDriver(
  service: SupabaseClient,
  suborder: { id: string; order_id: string; vendor_id: string; fulfillment: string; delivery_bundle_id: string | null }
): Promise<void> {
  if (suborder.fulfillment !== "delivery") return;
  const target = suborder.delivery_bundle_id
    ? { table: "delivery_bundles", id: suborder.delivery_bundle_id }
    : { table: "orders", id: suborder.order_id };
  try {
    const { data: vendor } = await service
      .from("vendors")
      .select("storefront_name, region_id, regions(name, time_zone, dispatch_emails)")
      .eq("id", suborder.vendor_id)
      .maybeSingle();
    const region = vendor?.regions as unknown as { name: string; time_zone: string; dispatch_emails: string[] } | null;
    if (!vendor?.region_id || !region) return;
    if (await regionHasActiveDriver(service, vendor.region_id)) return;

    // Once per order, or per bundle.
    const { data: already } = await service
      .from("audit_log")
      .select("id")
      .eq("action", NO_DRIVER_ALERT_ACTION)
      .eq("target_id", target.id)
      .limit(1);
    if ((already ?? []).length > 0) return;

    const recipients = region.dispatch_emails ?? [];
    await service.from("audit_log").insert({
      action: NO_DRIVER_ALERT_ACTION,
      target_table: target.table,
      target_id: target.id,
      reason: recipients.length > 0 ? "No active driver in the region when the order was paid" : "No active driver; region has no dispatch email",
      metadata: { region_id: vendor.region_id, order_id: suborder.order_id, recipients: recipients.length },
    });
    if (recipients.length === 0) return;

    // Kitchens on this delivery (every stop of a bundle) and the ready time.
    const stopsQuery = service.from("vendor_suborders").select("order_id, delivery_window_at, vendors(storefront_name)");
    const { data: stops } = suborder.delivery_bundle_id
      ? await stopsQuery.eq("delivery_bundle_id", suborder.delivery_bundle_id)
      : await stopsQuery.eq("id", suborder.id);
    const kitchens = (stops ?? [])
      .map((s) => (s.vendors as unknown as { storefront_name: string } | null)?.storefront_name)
      .filter(Boolean)
      .join(", ") || vendor.storefront_name;
    const readyAt = formatInZone(stops?.[0]?.delivery_window_at ?? null, region.time_zone);
    const orderLinks = [...new Set((stops ?? []).map((s) => s.order_id).concat(suborder.order_id))]
      .map((id) => `https://admin.cottomarket.com/dashboard/orders/${id}`)
      .join("\n");

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Cotto <notifications@cottomarket.com>",
        to: recipients,
        subject: `Delivery order with no active driver -- ${region.name}`,
        text:
          `A delivery order just came in for ${region.name}, and no delivery driver is on duty in the region right now.\n\n` +
          `${suborder.delivery_bundle_id ? "Bundled delivery from" : "Kitchen"}: ${kitchens}\n` +
          `Food ready: ${readyAt}\n\n` +
          `Please look for a driver to claim it. If none is found, the customer will be offered pickup or a refund.\n\n` +
          `Sign in to the admin console to see the order:\n${orderLinks}`,
      }),
    });
    if (!res.ok) throw new Error(`Resend API error (${res.status}): ${await res.text()}`);
  } catch (err) {
    try {
      await service.from("audit_log").insert({
        action: "dispatch_no_driver_alert_failed",
        target_table: target.table,
        target_id: target.id,
        reason: (err as Error).message,
        metadata: {},
      });
    } catch {
      // Best-effort.
    }
  }
}
