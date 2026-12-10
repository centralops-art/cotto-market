import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;

  const { data: review, error: reviewError } = await admin.service
    .from("reviews")
    .select("id, is_flagged, review_kitchen_flags(resolved_at)")
    .eq("id", id)
    .single();
  if (reviewError || !review) return NextResponse.json({ error: "Review not found" }, { status: 404 });
  const kitchenFlagOpen = !!review.review_kitchen_flags && !review.review_kitchen_flags.resolved_at;
  if (!review.is_flagged && !kitchenFlagOpen) return NextResponse.json({ error: "Review is not flagged" }, { status: 400 });

  // Keeping the review answers the kitchen's own flag too (migration 0092).
  if (kitchenFlagOpen) {
    const { error: flagError } = await admin.service
      .from("review_kitchen_flags")
      .update({ resolved_at: new Date().toISOString() })
      .eq("review_id", id);
    if (flagError) return NextResponse.json({ error: flagError.message }, { status: 500 });
  }

  const { error: updateError } = await admin.service
    .from("reviews")
    .update({ is_flagged: false, flagged_reason: null })
    .eq("id", id);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: review.is_flagged ? "review_restored" : "review_kept",
    target_table: "reviews",
    target_id: id,
  });

  return NextResponse.json({ ok: true });
}
