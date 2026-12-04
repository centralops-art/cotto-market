// Every-5-minute cron (see migration 0040): a driver claims a delivery,
// then goes dark. For claims stuck in claimed/en_route_to_pickup
// past the 20-minute threshold, auto-release back to the pool (food hasn't
// left the kitchen yet, safe to re-offer). For claims stuck in
// picked_up/en_route_to_customer past the same threshold, the food has
// already left the kitchen -- NOT safely auto-recoverable -- just notify
// dispatch once (idempotency marker: delivery_claims.stuck_notified_at,
// same pattern as drivers_license_expiry_warned_at).
//
// Queries vendor_suborders filtered by status, not delivery_claims filtered
// by released_at is null -- a successfully delivered/completed claim's
// released_at stays null forever (it was never released, it finished), so
// filtering on the claims table alone would scan an ever-growing set of
// historical completed claims too.
//
// Bundled delivery (§40) is handled per bundle, not per kitchen (its
// kitchens' claim rows point at a delivery_bundle_claims row):
//   - nothing picked up yet: released via release_delivery_bundle_claim 20
//     minutes after the LATER of the claim and the bundle's scheduled time
//     (the driver may claim early and wait for kitchens; founder default 7).
//   - anything picked up: never auto-released; dispatch is emailed once
//     (delivery_bundle_claims.stuck_notified_at) when there has been no
//     progress on any stop for 20 minutes.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { requireServiceRole } from "../_shared/require-service-role.ts";

const STUCK_THRESHOLD_MS = 20 * 60 * 1000; // 20 minutes (founder's decision -- spec suggested 60)

type StuckClaim = {
  id: string;
  claimed_at: string;
  en_route_to_pickup_at: string | null;
  picked_up_at: string | null;
  en_route_to_customer_at: string | null;
  stuck_notified_at: string | null;
  driver_vendor_id: string;
  released_at: string | null;
  delivery_bundle_claim_id: string | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  // Only pg_cron (service-role key) may start a run (§55).
  const denied = requireServiceRole(req, corsHeaders);
  if (denied) return denied;

  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = Date.now();

    const { data: stuckCandidates, error } = await service
      .from("vendor_suborders")
      .select(
        "id, status, vendors(storefront_name, regions(dispatch_emails)), delivery_claims(id, claimed_at, en_route_to_pickup_at, picked_up_at, en_route_to_customer_at, stuck_notified_at, driver_vendor_id, released_at, delivery_bundle_claim_id)"
      )
      .in("status", ["claimed", "en_route_to_pickup", "picked_up", "en_route_to_customer"]);
    if (error) throw error;

    let autoReleased = 0;
    let notified = 0;
    const bundleClaimIds = new Set<string>();

    for (const so of stuckCandidates ?? []) {
      const claims = (so.delivery_claims ?? []) as unknown as StuckClaim[];
      // Invariant: a suborder in these 4 statuses always has exactly one
      // active (released_at is null) claim -- release always flips status
      // back to 'ready' as part of the same transaction.
      const claim = claims.find((c) => c.released_at === null);
      if (!claim) continue;
      if (claim.delivery_bundle_claim_id) {
        bundleClaimIds.add(claim.delivery_bundle_claim_id);
        continue;
      }

      if (so.status === "claimed" || so.status === "en_route_to_pickup") {
        const since = so.status === "en_route_to_pickup" && claim.en_route_to_pickup_at ? claim.en_route_to_pickup_at : claim.claimed_at;
        if (now - new Date(since).getTime() < STUCK_THRESHOLD_MS) continue;

        // Reuse the exact release logic drivers use, via the service-role
        // client (auth.role() = 'service_role' inside the function skips
        // the ownership check) -- single source of truth, no drift.
        const { error: releaseErr } = await service.rpc("release_delivery_claim", {
          so_id: so.id,
          reason: "auto-released: driver went dark before pickup (20-minute watchdog)",
        });
        if (!releaseErr) {
          autoReleased++;
          await service.from("audit_log").insert({
            action: "delivery_claim_stuck_auto_released",
            target_table: "vendor_suborders",
            target_id: so.id,
            metadata: { claim_id: claim.id, stuck_status: so.status },
          });
        } else {
          await service.from("audit_log").insert({
            action: "delivery_claim_stuck_auto_release_failed",
            target_table: "vendor_suborders",
            target_id: so.id,
            reason: releaseErr.message,
            metadata: { claim_id: claim.id },
          });
        }
        continue;
      }

      // picked_up / en_route_to_customer: food is already out. NOT
      // auto-recoverable this phase -- notify dispatch once, don't
      // re-email on subsequent 5-minute runs for the same claim.
      if (claim.stuck_notified_at) continue;
      const since = so.status === "en_route_to_customer" && claim.en_route_to_customer_at ? claim.en_route_to_customer_at : claim.picked_up_at;
      if (!since || now - new Date(since).getTime() < STUCK_THRESHOLD_MS) continue;

      const cookVendor = so.vendors as unknown as { storefront_name: string; regions: { dispatch_emails: string[] } | null } | null;
      const dispatchEmails = cookVendor?.regions?.dispatch_emails ?? [];
      const { data: driverVendor } = await service.from("vendors").select("storefront_name").eq("id", claim.driver_vendor_id).single();

      const resendKey = Deno.env.get("RESEND_API_KEY");
      if (dispatchEmails.length > 0 && resendKey) {
        try {
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from: "Cotto <notifications@cottomarket.com>",
              to: dispatchEmails,
              subject: `Stuck delivery needs attention -- ${cookVendor?.storefront_name ?? "order"}`,
              text: `A delivery from ${cookVendor?.storefront_name ?? "a vendor"} has been stuck in status "${so.status}" for over 20 minutes.\n\nDriver: ${driverVendor?.storefront_name ?? claim.driver_vendor_id}\nSuborder: ${so.id}\n\nThis order cannot be auto-released (the food has already left the kitchen) -- please follow up with the driver directly.`,
            }),
          });
          if (!res.ok) throw new Error(`Resend API error (${res.status}): ${await res.text()}`);
        } catch (emailErr) {
          await service.from("audit_log").insert({
            action: "delivery_claim_stuck_notify_failed",
            target_table: "vendor_suborders",
            target_id: so.id,
            reason: (emailErr as Error).message,
            metadata: { claim_id: claim.id },
          });
        }
      }

      // Mark notified regardless of email success -- avoids retry-storming
      // Resend on a persistent config issue, same pattern as the driver's
      // license expiry cron (0034).
      await service.from("delivery_claims").update({ stuck_notified_at: new Date().toISOString() }).eq("id", claim.id);
      await service.from("audit_log").insert({
        action: "delivery_claim_stuck_notified",
        target_table: "vendor_suborders",
        target_id: so.id,
        metadata: { claim_id: claim.id, stuck_status: so.status },
      });
      notified++;
    }

    for (const bundleClaimId of bundleClaimIds) {
      try {
        const result = await checkBundle(service, bundleClaimId, now);
        if (result === "released") autoReleased++;
        if (result === "notified") notified++;
      } catch (err) {
        await service.from("audit_log").insert({
          action: "delivery_bundle_watchdog_failed",
          target_table: "delivery_bundle_claims",
          target_id: bundleClaimId,
          reason: (err as Error).message,
        });
      }
    }

    return new Response(JSON.stringify({ autoReleased, notified }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

const PICKED_UP = new Set(["picked_up", "en_route_to_customer", "delivered", "completed"]);

async function checkBundle(
  service: SupabaseClient,
  bundleClaimId: string,
  now: number
): Promise<"released" | "notified" | null> {
  const { data: bundleClaim } = await service
    .from("delivery_bundle_claims")
    .select("id, delivery_bundle_id, claimed_at, released_at, stuck_notified_at, driver_vendor_id")
    .eq("id", bundleClaimId)
    .maybeSingle();
  if (!bundleClaim || bundleClaim.released_at) return null;
  const { data: bundle } = await service
    .from("delivery_bundles")
    .select("id, status, delivery_window_at, region_id, regions(dispatch_emails)")
    .eq("id", bundleClaim.delivery_bundle_id)
    .single();
  if (!bundle || bundle.status !== "active") return null;
  const { data: kids } = await service
    .from("delivery_claims")
    .select("id, vendor_suborder_id, claimed_at, en_route_to_pickup_at, picked_up_at, en_route_to_customer_at, vendor_suborders(status, vendors(storefront_name))")
    .eq("delivery_bundle_claim_id", bundleClaimId)
    .is("released_at", null);
  const stops = (kids ?? []) as unknown as {
    id: string;
    vendor_suborder_id: string;
    claimed_at: string;
    en_route_to_pickup_at: string | null;
    picked_up_at: string | null;
    en_route_to_customer_at: string | null;
    vendor_suborders: { status: string; vendors: { storefront_name: string } | null } | null;
  }[];
  if (stops.length === 0) return null;

  const anyPickedUp = stops.some((k) => PICKED_UP.has(k.vendor_suborders?.status ?? ""));
  if (!anyPickedUp) {
    const since = Math.max(new Date(bundleClaim.claimed_at).getTime(), new Date(bundle.delivery_window_at).getTime());
    if (now - since < STUCK_THRESHOLD_MS) return null;
    const { error } = await service.rpc("release_delivery_bundle_claim", {
      p_bundle_id: bundle.id,
      reason: "auto-released: nothing picked up 20 minutes after the later of claim and scheduled time (bundle watchdog)",
    });
    await service.from("audit_log").insert({
      action: error ? "delivery_claim_stuck_auto_release_failed" : "delivery_claim_stuck_auto_released",
      target_table: "delivery_bundles",
      target_id: bundle.id,
      reason: error?.message ?? null,
      metadata: { bundle_claim_id: bundleClaimId },
    });
    return error ? null : "released";
  }

  if (bundleClaim.stuck_notified_at) return null;
  const lastProgress = Math.max(
    ...stops.map((k) =>
      Math.max(
        ...[k.claimed_at, k.en_route_to_pickup_at, k.picked_up_at, k.en_route_to_customer_at]
          .filter((t): t is string => !!t)
          .map((t) => new Date(t).getTime())
      )
    )
  );
  if (now - lastProgress < STUCK_THRESHOLD_MS) return null;

  const dispatchEmails = ((bundle.regions as unknown as { dispatch_emails: string[] } | null)?.dispatch_emails) ?? [];
  const { data: driverVendor } = await service.from("vendors").select("storefront_name").eq("id", bundleClaim.driver_vendor_id).single();
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const stopLines = stops
    .map((k) => `- ${k.vendor_suborders?.vendors?.storefront_name ?? "kitchen"}: ${k.vendor_suborders?.status ?? "?"}`)
    .join("\n");
  if (dispatchEmails.length > 0 && resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "Cotto <notifications@cottomarket.com>",
          to: dispatchEmails,
          subject: "Stuck bundled delivery needs attention",
          text: `A bundled delivery (one driver, several kitchens) has had no progress for over 20 minutes after food was picked up.\n\nDriver: ${driverVendor?.storefront_name ?? bundleClaim.driver_vendor_id}\nBundle: ${bundle.id}\n${stopLines}\n\nThis can't be auto-released (food has left a kitchen) -- please follow up with the driver directly.`,
        }),
      });
      if (!res.ok) throw new Error(`Resend API error (${res.status}): ${await res.text()}`);
    } catch (emailErr) {
      await service.from("audit_log").insert({
        action: "delivery_claim_stuck_notify_failed",
        target_table: "delivery_bundles",
        target_id: bundle.id,
        reason: (emailErr as Error).message,
        metadata: { bundle_claim_id: bundleClaimId },
      });
    }
  }
  await service.from("delivery_bundle_claims").update({ stuck_notified_at: new Date().toISOString() }).eq("id", bundleClaimId);
  await service.from("audit_log").insert({
    action: "delivery_claim_stuck_notified",
    target_table: "delivery_bundles",
    target_id: bundle.id,
    metadata: { bundle_claim_id: bundleClaimId },
  });
  return "notified";
}
