import { NextResponse } from "next/server";
import { z } from "zod";
import { canEditRegion } from "@/lib/admin-access";
import { requireAdmin } from "@/lib/require-admin";

const bodySchema = z
  .object({
    // Display name only; the slug stays (New region finds its template by slug).
    name: z.string().trim().min(2, "Give the region a name").max(80).optional(),
    dispatch_contact_name: z.string().trim().nullable(),
    dispatch_phone: z.string().trim().nullable(),
    dispatch_emails: z.array(z.string().email()),
    base_delivery_fee_cents: z.number().int().min(0),
    per_mile_fee_cents: z.number().int().min(0),
    free_delivery_miles: z.number().min(0),
    delivery_payout_split_pct: z.number().min(0).max(100),
    // Bundled delivery (HANDOFF.md §40, migration 0072).
    stop_fee_cents: z.number().int().min(0),
    max_bundle_route_miles: z.number().gt(0, "Max bundle route must be more than 0 miles"),
    claim_window_t1_minutes: z.number().int().min(1),
    claim_window_t2_minutes: z.number().int().min(1),
    claim_window_t3_minutes: z.number().int().min(1),
    delivery_conflict_rule: z.enum(["soft_warning", "hard_block"]),
    // Multi-state (HANDOFF §54 B step 6). The database refuses a state
    // change while the region has kitchens and checks the time zone (0078).
    state: z.string().regex(/^[A-Z]{2}$/, "Choose a state").optional(),
    time_zone: z.string().trim().min(1, "Choose a time zone").optional(),
  })
  // Mirrors the DB check constraint (migration 0051) -- validated here too so
  // the admin gets a clear message instead of a raw Postgres constraint error.
  .refine((v) => v.claim_window_t1_minutes < v.claim_window_t2_minutes, {
    message: "T1 must be less than T2",
    path: ["claim_window_t1_minutes"],
  })
  .refine((v) => v.claim_window_t2_minutes < v.claim_window_t3_minutes, {
    message: "T2 must be less than T3",
    path: ["claim_window_t2_minutes"],
  });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;
  if (!canEditRegion(admin.me, id)) {
    return NextResponse.json({ error: "You can view this region's settings, but not change them." }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const { data: region, error: regionError } = await admin.service.from("regions").select("id, name").eq("id", id).single();
  if (regionError || !region) return NextResponse.json({ error: "Region not found" }, { status: 404 });

  const newName = parsed.data.name;
  if (newName && newName.toLowerCase() !== region.name.toLowerCase()) {
    const { data: sameName } = await admin.service.from("regions").select("id").ilike("name", newName).neq("id", id).limit(1);
    if (sameName?.length) return NextResponse.json({ error: `A region named "${newName}" already exists` }, { status: 409 });
  }

  const { error: updateError } = await admin.service.from("regions").update(parsed.data).eq("id", id);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: "region_settings_updated",
    target_table: "regions",
    target_id: id,
    metadata: newName && newName !== region.name ? { ...parsed.data, renamed_from: region.name } : parsed.data,
  });

  return NextResponse.json({ ok: true });
}
