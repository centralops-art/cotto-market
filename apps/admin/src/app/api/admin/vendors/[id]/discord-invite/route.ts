import { NextResponse } from "next/server";
import { canAccessVendor, requireAdmin } from "@/lib/require-admin";
import { sendEmail } from "@/lib/resend";
import { DISCORD_INVITE_AUDIT_ACTION, VENDOR_DISCORD_INVITE_URL } from "@/lib/discord";

/** Emails the vendor the Cotto vendor Discord invite and records it in
 * audit_log, so the vendor list can show who has already been sent it. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;
  if (!(await canAccessVendor(admin, id))) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });

  const { data: vendor, error: vendorError } = await admin.service
    .from("vendors")
    .select("id, storefront_name, email")
    .eq("id", id)
    .single();
  if (vendorError || !vendor) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  if (!vendor.email) return NextResponse.json({ error: "This vendor has no email on file. Copy the link instead." }, { status: 400 });

  const result = await sendEmail({
    to: vendor.email,
    subject: "Join the Cotto vendor community on Discord",
    text:
      `Hi ${vendor.storefront_name}!\n\n` +
      `Cotto has a Discord server for our cooks: a place to ask questions, get updates from the Cotto team, and swap tips with other vendors.\n\n` +
      `Join here: ${VENDOR_DISCORD_INVITE_URL}\n\n` +
      `See you there,\nThe Cotto team`,
  });
  if (result.error) return NextResponse.json({ error: result.error }, { status: 502 });

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: DISCORD_INVITE_AUDIT_ACTION,
    target_table: "vendors",
    target_id: id,
    metadata: { to: vendor.email },
  });

  return NextResponse.json({ ok: true });
}
