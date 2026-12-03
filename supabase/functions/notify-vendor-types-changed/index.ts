// Emails the admin allow-list (system_settings.admin_allow_list) when a
// vendor changes their vendor types from the storefront editor, e.g. a home
// cook adding Food Truck, which usually means a different permit. The change
// itself is already saved; this is a heads-up for review, not a gate.
// Body: { vendorId, previousTypes }. The current types are read from the
// database; previousTypes comes from the app and is only shown for context.
// Requires the RESEND_API_KEY secret.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const TYPE_LABELS: Record<string, string> = {
  home_cook: "Home Cook",
  farmers_market: "Farmers Market",
  pop_up: "Pop-Up",
  food_truck: "Food Truck",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function describe(types: string[]) {
  return types.length ? types.map((t) => TYPE_LABELS[t] ?? t).join(", ") : "(none)";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const { vendorId, previousTypes } = await req.json();
    if (!vendorId) return json({ error: "vendorId is required" }, 400);
    // Untrusted, display-only: keep known type keys and nothing else.
    const previous: string[] = Array.isArray(previousTypes)
      ? previousTypes.filter((t: unknown): t is string => typeof t === "string" && t in TYPE_LABELS)
      : [];

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    // Explicit owner check: vendors RLS lets anyone read an active vendor
    // row, so the JWT-scoped select alone does not prove ownership (§44).
    const { data: { user: caller } } = await supabase.auth.getUser();
    const callerId = caller?.id ?? "00000000-0000-0000-0000-000000000000";
    const { data: vendor, error: vendorError } = await supabase
      .from("vendors")
      .select("id, storefront_name, status, vendor_types")
      .eq("id", vendorId)
      .eq("owner_profile_id", callerId)
      .single();
    if (vendorError || !vendor) return json({ error: "Vendor not found or not yours" }, 404);

    // Drafts are still onboarding; admin sees their types at review.
    if (vendor.status === "draft") return json({ sent: false, reason: "draft" });

    const current: string[] = vendor.vendor_types ?? [];
    const added = current.filter((t) => !previous.includes(t));
    const removed = previous.filter((t) => !current.includes(t));
    if (added.length === 0 && removed.length === 0) return json({ sent: false, reason: "unchanged" });

    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return json({ error: "Resend isn't configured yet -- set RESEND_API_KEY." }, 503);

    // admin_allow_list is service-role-only (see migration 0010's column grant).
    const serviceClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: settings, error: settingsError } = await serviceClient
      .from("system_settings")
      .select("admin_allow_list")
      .eq("id", 1)
      .single();
    if (settingsError || !settings) throw settingsError ?? new Error("system_settings not found");

    const lines = [
      `${vendor.storefront_name} changed their vendor types.`,
      "",
      `Now: ${describe(current)}`,
      `Before: ${describe(previous)}`,
      ...(added.length ? [`Added: ${describe(added)}`] : []),
      ...(removed.length ? [`Removed: ${describe(removed)}`] : []),
      "",
      "The change is already live in the app. Check that their permits still fit how they sell:",
      `https://admin.cottomarket.com/dashboard/vendors/${vendor.id}`,
    ];

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Cotto <notifications@cottomarket.com>",
        to: settings.admin_allow_list,
        subject: `Vendor type changed: ${vendor.storefront_name}`,
        text: lines.join("\n"),
      }),
    });
    if (!emailRes.ok) {
      const body = await emailRes.text();
      throw new Error(`Resend API error (${emailRes.status}): ${body}`);
    }

    return json({ sent: true });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
