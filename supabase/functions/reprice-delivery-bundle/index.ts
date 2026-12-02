// Server-to-server only (HANDOFF.md §40 step 5): the admin app calls this
// after refunding one kitchen of a bundled delivery, so the bundle is
// re-priced with the same code the cook-cancel and no-driver paths use
// (_shared/bundle-reprice.ts). Requires the service-role key.
//
// Request: { bundleId, reason }. Response: a RepriceResult.
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";
import { corsHeaders } from "../_shared/cors.ts";
import { repriceDeliveryBundle } from "../_shared/bundle-reprice.ts";

function jwtRole(authHeader: string | null): string | null {
  const token = authHeader?.replace(/^Bearer\s+/i, "");
  const payload = token?.split(".")[1];
  if (!payload) return null;
  try {
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role ?? null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    // The gateway verifies the JWT signature (verify_jwt on); only the
    // service role may call this.
    if (jwtRole(req.headers.get("Authorization")) !== "service_role") return json({ error: "Not authorized" }, 403);

    const { bundleId, reason } = (await req.json()) as { bundleId?: string; reason?: string };
    if (!bundleId) return json({ error: "bundleId is required" }, 400);

    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2025-08-27.basil" });
    return json(await repriceDeliveryBundle(service, stripe, bundleId, reason ?? "admin refund"));
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
