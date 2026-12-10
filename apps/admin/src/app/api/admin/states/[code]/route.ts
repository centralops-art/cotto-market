import { NextResponse } from "next/server";
import { z } from "zod";
import { requireGlobalAdmin } from "@/lib/require-admin";
import { emailReleasedVendors } from "@/lib/region-zips";
import type { Json } from "@cotto/shared";

// Saves a state's settings (HANDOFF.md §54 B, step 6). The database does the
// placement work (0078 apply_state_open_change): opening releases waitlisted
// kitchens whose ZIP an active region of the state covers; closing is refused
// while the state has placed kitchens. This route emails the released ones.
const bodySchema = z.object({
  is_open: z.boolean(),
  time_zone: z.string().trim().min(1, "Choose a time zone"),
  tax_id_label: z.string().trim().min(3, "Give the tax ID a label").max(120),
  tax_id_pattern: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .refine((p) => {
      if (!p) return true;
      try {
        new RegExp(p);
        return true;
      } catch {
        return false;
      }
    }, "The tax ID format isn't a valid regular expression"),
  tax_id_example: z.string().trim().max(60).nullable(),
  delivery_fee_taxed: z.boolean(),
  rdf_cents: z.number().int().min(0).max(1000, "A retail delivery fee over $10 looks wrong"),
  rdf_exempt_rule: z.enum(["none", "food", "all_items_exempt"]),
  rdf_min_order_cents: z.number().int().min(0),
  rdf_effective_from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be a date")
    .nullable(),
  admin_notes: z.string().max(10000).nullable(),
});

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const admin = await requireGlobalAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const code = (await params).code.toUpperCase();

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const { data: before, error: readError } = await admin.service.from("states").select("*").eq("code", code).maybeSingle();
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });
  if (!before) return NextResponse.json({ error: "State not found" }, { status: 404 });

  const opening = parsed.data.is_open && !before.is_open;

  // Waitlisted kitchens in this state, read before the save that may release them.
  let candidates: string[] = [];
  if (opening) {
    const { data, error } = await admin.service
      .from("vendors")
      .select("id, state")
      .eq("status", "waitlisted")
      .ilike("state", code)
      .is("deleted_at", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    candidates = (data ?? []).filter((v) => (v.state ?? "").trim().toUpperCase() === code).map((v) => v.id);
  }

  const { error: updateError } = await admin.service.from("states").update(parsed.data).eq("code", code);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 409 });

  let released: number | undefined;
  let emails = { sent: 0, errors: [] as string[] };
  if (opening) {
    if (candidates.length) {
      const { count } = await admin.service
        .from("vendors")
        .select("id", { count: "exact", head: true })
        .in("id", candidates)
        .eq("status", "pending_review");
      released = count ?? 0;
      emails = await emailReleasedVendors(admin.service, candidates, before.name);
    } else {
      released = 0;
    }
  }

  // What changed, for the audit log (admin_notes text itself is left out).
  const changed: Record<string, Json> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (key === "admin_notes") {
      if ((before.admin_notes ?? null) !== value) changed.admin_notes = "updated";
    } else if (before[key as keyof typeof before] !== value) {
      changed[key] = { from: before[key as keyof typeof before] as Json, to: value as Json };
    }
  }
  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: opening ? "state_opened" : parsed.data.is_open !== before.is_open ? "state_closed" : "state_settings_updated",
    target_table: "states",
    target_id: null,
    reason: code,
    metadata: { state: code, changed, released: released ?? null, released_emails_sent: emails.sent },
  });

  return NextResponse.json({ ok: true, released, emailsSent: emails.sent, emailErrors: emails.errors });
}
