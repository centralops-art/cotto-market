import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { workItemError } from "@/lib/work-items";

/** Decides a flagged review the caller has claimed. The database checks their
 * area and claim, and records the decision with a copy of the review. */
export async function resolveReview(reviewId: string, action: "keep" | "delete") {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const { error } = await admin.service.rpc("admin_resolve_review", {
    p_admin_id: admin.me.id,
    p_review_id: reviewId,
    p_action: action,
  });
  return error ? workItemError(error) : NextResponse.json({ ok: true });
}
