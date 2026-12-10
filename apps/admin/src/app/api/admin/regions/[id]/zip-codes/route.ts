import { NextResponse } from "next/server";
import { z } from "zod";
import { canEditRegion } from "@/lib/admin-access";
import { requireAdmin } from "@/lib/require-admin";
import { emailReleasedVendors, parseZips, previewZipChange, saveRegionZips, waitlistedVendorIds } from "@/lib/region-zips";

// Sets a region's ZIP list (HANDOFF.md §50). dryRun returns the preview only.
// A ZIP taken from another region is a move (its vendors follow) and needs
// confirmMoves. Removing a ZIP that still has vendors is refused; the
// database refuses it too (migration 0075).
const bodySchema = z.object({
  zipCodes: z.union([z.string(), z.array(z.string())]),
  dryRun: z.boolean().default(false),
  confirmMoves: z.boolean().default(false),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;
  if (!canEditRegion(admin.me, id)) {
    return NextResponse.json({ error: "You can view this region's settings, but not change them." }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const { zips, invalid } = parseZips(parsed.data.zipCodes);
  if (invalid.length) {
    return NextResponse.json({ error: `Not 5-digit ZIP codes: ${invalid.join(", ")}` }, { status: 400 });
  }

  let preview;
  try {
    preview = await previewZipChange(admin.service, id, zips);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 404 });
  }
  // Moving a ZIP changes the region it leaves too, so it takes edit rights on both.
  const notMine = preview.added.filter((a) => a.fromRegion && !canEditRegion(admin.me, a.fromRegion.id)).map((a) => a.zip);
  if (notMine.length) {
    return NextResponse.json(
      { error: `ZIP ${notMine.join(", ")} belongs to a region you don't manage. Ask a Global Admin to move it.` },
      { status: 403 }
    );
  }
  if (parsed.data.dryRun) return NextResponse.json({ preview });

  if (preview.blocked) {
    const stuck = preview.removed.filter((r) => r.vendors > 0).map((r) => r.zip);
    return NextResponse.json(
      { error: `ZIP ${stuck.join(", ")} still has vendors. Move it to another region instead of removing it.`, preview },
      { status: 409 }
    );
  }
  if (preview.hasMoves && !parsed.data.confirmMoves) {
    return NextResponse.json({ error: "Some ZIPs move from another region. Confirm the move first.", preview }, { status: 409 });
  }

  const candidates = await waitlistedVendorIds(admin.service, preview.added.map((a) => a.zip));
  const saveError = await saveRegionZips(admin.service, id, zips);
  if (saveError) return NextResponse.json({ error: saveError, preview }, { status: 409 });

  // Waitlisted vendors in newly served ZIPs are now pending review: tell them.
  const { data: region } = await admin.service.from("regions").select("name").eq("id", id).single();
  const released = await emailReleasedVendors(admin.service, candidates, region?.name ?? "your region");

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: "region_zip_codes_updated",
    target_table: "regions",
    target_id: id,
    metadata: { zip_codes: zips, added: preview.added, removed: preview.removed, released_emails_sent: released.sent },
  });

  return NextResponse.json({ ok: true, preview, releasedEmailsSent: released.sent, emailErrors: released.errors });
}
