import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { WORK_ITEM_TYPES, workItemError } from "@/lib/work-items";

const bodySchema = z.object({
  itemType: z.enum(WORK_ITEM_TYPES),
  itemId: z.string().uuid(),
  action: z.enum(["claim", "release"]),
});

/** Claim (or take over) and release a flagged review or application. Who may
 * do what is decided in the database: admin_claim_item, migration 0093. */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const { itemType, itemId, action } = parsed.data;

  const { error } = await admin.service.rpc(action === "claim" ? "admin_claim_item" : "admin_release_item", {
    p_admin_id: admin.me.id,
    p_item_type: itemType,
    p_item_id: itemId,
  });
  return error ? workItemError(error) : NextResponse.json({ ok: true });
}
