import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { adminAuditMetadata, checkAdminChange, updateAdminSchema } from "@/lib/save-admin";

/** Changes an admin's name, level, regions or ZIPs, or switches them off or
 * on. It applies to their next click: access is read on every request. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;

  const parsed = updateAdminSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const { data: target } = await admin.service.from("admin_users").select("*").eq("id", id).maybeSingle();
  if (!target) return NextResponse.json({ error: "Admin not found" }, { status: 404 });

  const checked = await checkAdminChange(admin, target, parsed.data);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 403 });

  const { data: updated, error } = await admin.service
    .from("admin_users")
    .update(checked.values)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: updated.is_active === target.is_active ? "admin_updated" : updated.is_active ? "admin_switched_on" : "admin_switched_off",
    target_table: "admin_users",
    target_id: id,
    metadata: { from: adminAuditMetadata(target), to: adminAuditMetadata(updated) },
  });
  return NextResponse.json({ ok: true });
}
