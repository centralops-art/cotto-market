// Sets up Stripe Tax on a cook's own connected account (HANDOFF.md §39).
//
// Under Direct charges the cook is merchant of record, so tax calculations
// and transactions run on the cook's account. Without a head office and a
// registration in the kitchen's state there, Stripe Tax calculates $0. Cotto
// does the setup by API (founder decision 2026-11-22) from:
//   - the kitchen address already on the vendor row (head office), and
//   - the cook's state sales tax ID, which they enter.
// Stripe's US registration doesn't take the state ID; it's stored for records
// (in vendors.il_tax_account_id, named before other states: it holds the
// kitchen state's ID).
//
// Multi-state (HANDOFF §54 B step 2): works for any state that is open in
// public.states (0077). The tax ID label and format come from that row. A
// state with no statewide sales tax gets the head office but no registration.
//
// Request: { vendorId, taxAccountId } (app builds before step 5 send
// ilTaxAccountId instead; both are accepted). Requires STRIPE_SECRET_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";
import { corsHeaders } from "../_shared/cors.ts";

// States with no statewide sales tax: no Stripe registration, and the tax ID
// is optional. (Alaska has local sales taxes; not handled here.)
const NO_STATE_SALES_TAX = new Set(["AK", "DE", "MT", "NH", "OR"]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const body = await req.json();
    const vendorId = body?.vendorId;
    const rawTaxId = String(body?.taxAccountId ?? body?.ilTaxAccountId ?? "").trim();
    if (!vendorId) return json({ error: "vendorId is required" }, 400);

    // Caller's own JWT identifies them; ownership is checked explicitly
    // (vendors_select RLS lets anyone read an ACTIVE vendor row).
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await supabase.auth.getUser();
    if (!caller) return json({ error: "Not signed in" }, 401);
    // Service role for the read: the street address isn't readable by app
    // users once 0068 is applied (§44). Scoped to the caller's own vendor.
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const callerId = caller.id;
    const { data: vendor, error: vendorError } = await service
      .from("vendors")
      .select("id, stripe_account_id, stripe_account_model, address_line1, city, state, zip")
      .eq("id", vendorId)
      .eq("owner_profile_id", callerId)
      .single();
    if (vendorError || !vendor) return json({ error: "Vendor not found or not yours" }, 404);

    if (!vendor.stripe_account_id || vendor.stripe_account_model !== "full") {
      return json({ error: "Connect with Stripe first, then set up sales tax." }, 409);
    }
    if (!vendor.address_line1 || !vendor.city || !vendor.state || !vendor.zip) {
      return json({ error: "Add your kitchen's full address to your storefront first." }, 409);
    }

    const stateCode = vendor.state.trim().toUpperCase();
    const { data: state } = await service
      .from("states")
      .select("code, name, is_open, tax_id_label, tax_id_pattern, tax_id_example")
      .eq("code", stateCode)
      .maybeSingle();
    if (!state) return json({ error: "Your kitchen address needs a valid two-letter US state." }, 409);
    if (!state.is_open) return json({ error: `Cotto isn't open to kitchens in ${state.name} yet.` }, 409);

    // State tax ID: required where there is state sales tax, and checked
    // against the state's pattern (after removing spaces and dashes) if it
    // has one.
    const hasSalesTax = !NO_STATE_SALES_TAX.has(stateCode);
    const digits = rawTaxId.replace(/[\s-]/g, "");
    const example = state.tax_id_example ? ` (e.g. ${state.tax_id_example})` : "";
    if (hasSalesTax && !digits) return json({ error: `Enter your ${state.tax_id_label}${example}.` }, 400);
    if (digits && state.tax_id_pattern && !new RegExp(state.tax_id_pattern).test(digits)) {
      return json({ error: `That doesn't look like a valid ${state.tax_id_label}${example}.` }, 400);
    }
    // Illinois keeps today's 1234-5678 format; other states are stored as typed.
    const normalizedTaxId =
      stateCode === "IL" && /^\d{8}$/.test(digits) ? `${digits.slice(0, 4)}-${digits.slice(4)}` : rawTaxId || null;

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) return json({ error: "Tax setup is temporarily unavailable. Please try again later." }, 503);
    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    const stripeAccount = vendor.stripe_account_id;

    await stripe.tax.settings.update(
      {
        head_office: {
          address: {
            line1: vendor.address_line1,
            city: vendor.city,
            state: stateCode,
            postal_code: vendor.zip,
            country: "US",
          },
        },
      },
      { stripeAccount }
    );

    // Reuse an existing active registration for this state (e.g. a retry, or
    // the cook added one in their own dashboard) rather than creating a
    // duplicate. None where the state has no sales tax.
    let registrationId: string | null = null;
    if (hasSalesTax) {
      const existing = await stripe.tax.registrations.list({ status: "active", limit: 100 }, { stripeAccount });
      let registration = existing.data.find(
        (r) =>
          r.country === "US" && r.country_options.us?.state === stateCode && r.country_options.us?.type === "state_sales_tax"
      );
      if (!registration) {
        registration = await stripe.tax.registrations.create(
          { country: "US", country_options: { us: { state: stateCode, type: "state_sales_tax" } }, active_from: "now" },
          { stripeAccount }
        );
      }
      registrationId = registration.id;
    }

    // Service role: these vendor columns are server-only (guard, 0064).
    const { error: updateError } = await service
      .from("vendors")
      .update({
        il_tax_account_id: normalizedTaxId,
        stripe_tax_registration_id: registrationId,
        stripe_tax_ready_at: new Date().toISOString(),
      })
      .eq("id", vendor.id)
      // Don't mark a replaced account ready if onboarding swapped it meanwhile.
      .eq("stripe_account_id", stripeAccount);
    if (updateError) throw updateError;

    // ilTaxAccountId is kept for app builds before step 5.
    return json({ taxReady: true, taxAccountId: normalizedTaxId, ilTaxAccountId: normalizedTaxId, state: stateCode });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
