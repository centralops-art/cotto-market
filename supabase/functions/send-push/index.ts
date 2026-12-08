// Pushes for events the database notices (HANDOFF.md §63 group 6, migration
// 0090): a new message on an order, and a delivery job entering the pool.
// Called only by the database (pg_net, service-role key). Order updates and
// waitlist pushes are sent by their own functions with _shared/push.ts.
//
// Body: { event: "message", message_id } or
//       { event: "delivery_job", job_kind: "suborder" | "bundle", job_id }.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireServiceRole } from "../_shared/require-service-role.ts";
import { loadSettings, sendPush } from "../_shared/push.ts";

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const firstName = (full: string | null | undefined) => (full ?? "").trim().split(/\s+/)[0] || "Someone";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const denied = requireServiceRole(req, corsHeaders);
  if (denied) return denied;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = (await req.json()) as { event?: string; message_id?: string; job_kind?: string; job_id?: string };

    if (body.event === "message" && body.message_id) {
      const { data: m } = await service
        .from("messages")
        .select("id, body, from_profile_id, to_profile_id, vendor_suborder_id, vendor_suborders(order_id, vendor_id, orders(customer_profile_id), vendors(storefront_name, owner_profile_id))")
        .eq("id", body.message_id)
        .maybeSingle();
      if (!m) return json({ sent: 0, reason: "message not found" });
      const settings = (await loadSettings(service, [m.to_profile_id])).get(m.to_profile_id)!;
      if (settings.messages !== "push") return json({ sent: 0, reason: "off" });

      const so = m.vendor_suborders as unknown as {
        orders: { customer_profile_id: string } | null;
        vendors: { storefront_name: string; owner_profile_id: string } | null;
      } | null;
      const toCustomer = so?.orders?.customer_profile_id === m.to_profile_id;
      let from: string;
      if (so?.vendors && so.vendors.owner_profile_id === m.from_profile_id) {
        from = so.vendors.storefront_name;
      } else {
        const { data: p } = await service.from("profiles").select("full_name").eq("id", m.from_profile_id).maybeSingle();
        from = firstName(p?.full_name);
      }
      const sent = await sendPush(service, [m.to_profile_id], {
        title: `New message from ${from}`,
        body: clip(m.body, 140),
        url: toCustomer ? `/order-tracking/${m.vendor_suborder_id}` : `/kitchen/${m.vendor_suborder_id}`,
      });
      return json({ sent });
    }

    if (body.event === "delivery_job" && body.job_id && (body.job_kind === "suborder" || body.job_kind === "bundle")) {
      let regionId: string | null = null;
      let title = "New delivery job";
      let text = "";
      if (body.job_kind === "suborder") {
        const { data: so } = await service
          .from("vendor_suborders")
          .select("delivery_fee_cents, vendors(storefront_name, city, region_id, regions(delivery_payout_split_pct))")
          .eq("id", body.job_id)
          .maybeSingle();
        const v = so?.vendors as unknown as {
          storefront_name: string;
          city: string | null;
          region_id: string | null;
          regions: { delivery_payout_split_pct: number } | null;
        } | null;
        if (!so || !v) return json({ sent: 0, reason: "job not found" });
        regionId = v.region_id;
        const payout = Math.round(((so.delivery_fee_cents ?? 0) * Number(v.regions?.delivery_payout_split_pct ?? 0)) / 100);
        text = `Pickup at ${v.storefront_name}${v.city ? ` in ${v.city}` : ""}. About ${money(payout)} for you.`;
      } else {
        const { data: b } = await service
          .from("delivery_bundles")
          .select("region_id, delivery_fee_cents, regions(delivery_payout_split_pct)")
          .eq("id", body.job_id)
          .maybeSingle();
        if (!b) return json({ sent: 0, reason: "job not found" });
        const { count } = await service
          .from("vendor_suborders")
          .select("id", { count: "exact", head: true })
          .eq("delivery_bundle_id", body.job_id)
          .not("status", "in", "(cancelled,refunded)");
        regionId = b.region_id;
        const split = Number((b.regions as unknown as { delivery_payout_split_pct: number } | null)?.delivery_payout_split_pct ?? 0);
        const payout = Math.round(((b.delivery_fee_cents ?? 0) * split) / 100);
        title = "New bundled delivery";
        text = `${count ?? 0} kitchens, one drop-off. About ${money(payout)} for you.`;
      }
      if (!regionId) return json({ sent: 0, reason: "no region" });

      // On-duty, active drivers in the job's region (the same drivers who see
      // it in the Deliveries tab pool).
      const { data: drivers } = await service
        .from("vendor_delivery_profiles")
        .select("vendors!inner(owner_profile_id, region_id)")
        .eq("status", "delivery_active")
        .eq("on_duty", true)
        .eq("vendors.region_id", regionId);
      const ids = Array.from(
        new Set((drivers ?? []).map((d) => (d.vendors as unknown as { owner_profile_id: string }).owner_profile_id))
      );
      const settings = await loadSettings(service, ids);
      const wanted = ids.filter((id) => settings.get(id)?.delivery_jobs === "push");
      const sent = await sendPush(service, wanted, { title, body: text, url: "/deliveries" });
      return json({ sent });
    }

    return json({ error: "Unknown event" }, 400);
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
