import { NextResponse } from "next/server";
import { z } from "zod";
import { requireGlobalAdmin } from "@/lib/require-admin";
import { emailReleasedVendors, parseZips, previewZipChange, saveRegionZips, waitlistedVendorIds } from "@/lib/region-zips";

// Creates a region (HANDOFF.md §50, founder decision 6): every setting is
// copied from an existing region (North Shore Chicago by default, chosen in
// the form), so only the name and ZIPs are new. The region starts active.
// ZIPs taken from another region are moves and need confirmMoves.
const bodySchema = z.object({
  name: z.string().trim().min(2, "Give the region a name").max(80),
  copyFromId: z.string().uuid("Choose a region to copy settings from"),
  // Multi-state (HANDOFF §54 B step 6); default to the copied region's.
  state: z.string().regex(/^[A-Z]{2}$/, "Choose a state").optional(),
  timeZone: z.string().trim().min(1).optional(),
  zipCodes: z.union([z.string(), z.array(z.string())]).default([]),
  dryRun: z.boolean().default(false),
  confirmMoves: z.boolean().default(false),
});

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function POST(request: Request) {
  const admin = await requireGlobalAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const { name, copyFromId, dryRun, confirmMoves } = parsed.data;

  const { zips, invalid } = parseZips(parsed.data.zipCodes);
  if (invalid.length) {
    return NextResponse.json({ error: `Not 5-digit ZIP codes: ${invalid.join(", ")}` }, { status: 400 });
  }

  const { data: source, error: sourceError } = await admin.service.from("regions").select("*").eq("id", copyFromId).single();
  if (sourceError || !source) return NextResponse.json({ error: "The region to copy from wasn't found" }, { status: 404 });

  const { data: sameName } = await admin.service.from("regions").select("id").ilike("name", name).limit(1);
  if (sameName?.length) return NextResponse.json({ error: `A region named "${name}" already exists` }, { status: 409 });

  const state = parsed.data.state ?? source.state;
  const timeZone = parsed.data.timeZone ?? (parsed.data.state && parsed.data.state !== source.state ? null : source.time_zone);
  const { data: stateRow } = await admin.service.from("states").select("code, time_zone").eq("code", state).maybeSingle();
  if (!stateRow) return NextResponse.json({ error: "Choose a US state" }, { status: 400 });

  const preview = await previewZipChange(admin.service, null, zips, state);
  if (dryRun) return NextResponse.json({ preview });
  if (preview.hasMoves && !confirmMoves) {
    return NextResponse.json({ error: "Some ZIPs move from another region. Confirm the move first.", preview }, { status: 409 });
  }

  // Unique slug from the name.
  const base = slugify(name) || "region";
  const { data: taken } = await admin.service.from("regions").select("slug").like("slug", `${base}%`);
  const takenSlugs = new Set((taken ?? []).map((r) => r.slug));
  let slug = base;
  for (let n = 2; takenSlugs.has(slug); n++) slug = `${base}-${n}`;

  // Copy every setting except identity, ZIPs and timestamps.
  const settings: Partial<typeof source> = { ...source };
  for (const key of ["id", "name", "slug", "zip_codes", "is_active", "created_at", "updated_at"] as const) delete settings[key];
  const { data: created, error: insertError } = await admin.service
    .from("regions")
    // State and time zone from the form (0078 checks the zone).
    .insert({ ...settings, state, time_zone: timeZone ?? stateRow.time_zone, name, slug, zip_codes: [], is_active: true })
    .select("id")
    .single();
  if (insertError || !created) return NextResponse.json({ error: insertError?.message ?? "Couldn't create the region" }, { status: 500 });

  let released = { sent: 0, errors: [] as string[] };
  if (zips.length) {
    const candidates = await waitlistedVendorIds(admin.service, zips);
    const saveError = await saveRegionZips(admin.service, created.id, zips);
    if (saveError) {
      // Nothing can point at a region this new yet, so undo it cleanly.
      await admin.service.from("regions").delete().eq("id", created.id);
      return NextResponse.json({ error: saveError, preview }, { status: 409 });
    }
    // Waitlisted vendors in these ZIPs are now pending review: tell them.
    released = await emailReleasedVendors(admin.service, candidates, name);
  }

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: "region_created",
    target_table: "regions",
    target_id: created.id,
    metadata: { name, slug, state, copied_from: source.id, zip_codes: zips, added: preview.added, released_emails_sent: released.sent },
  });

  return NextResponse.json({ ok: true, id: created.id, preview, releasedEmailsSent: released.sent, emailErrors: released.errors });
}
