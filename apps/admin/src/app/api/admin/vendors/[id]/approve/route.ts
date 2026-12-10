import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { resolveApplication } from "@/lib/work-items";
import { sendEmail } from "@/lib/resend";
import { DISCORD_INVITE_AUDIT_ACTION, VENDOR_DISCORD_INVITE_URL } from "@/lib/discord";

/** The vendor-facing kitchen dashboard website (HANDOFF.md §60). */
const KITCHEN_DASHBOARD_URL = "https://www.cottomarket.com/kitchen";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;

  const { data: vendor, error: vendorError } = await admin.service
    .from("vendors")
    .select("id, storefront_name, email, status")
    .eq("id", id)
    .single();
  if (vendorError || !vendor) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });

  // Refused unless it's in this admin's area, still pending, and claimed by
  // them. Also sets the status and writes the audit log (migration 0093).
  const refused = await resolveApplication(admin, "vendor_application", id, { approve: true });
  if (refused) return refused;

  // The approval email carries the vendor Discord invite, so every approved
  // vendor gets it automatically. On success it's logged like a manual send,
  // so the vendor list shows it as sent.
  let emailError: string | undefined;
  if (vendor.email) {
    const result = await sendEmail({
      to: vendor.email,
      subject: "Your Cotto vendor application was approved",
      text:
        `Good news, ${vendor.storefront_name}! Your cook application was approved. Open the Cotto app to build your storefront.\n\n` +
        `You can also manage your storefront, menu and analytics from a computer on the Kitchen Dashboard. Log in with the same email and password you use in the Cotto app:\n` +
        `${KITCHEN_DASHBOARD_URL}\n\n` +
        `Join the Cotto vendor community on Discord to ask questions, get updates from the Cotto team, and swap tips with other cooks:\n` +
        `${VENDOR_DISCORD_INVITE_URL}`,
    });
    emailError = result.error;
    if (!result.error) {
      await admin.service.from("audit_log").insert({
        actor_profile_id: admin.user.id,
        action: DISCORD_INVITE_AUDIT_ACTION,
        target_table: "vendors",
        target_id: id,
        metadata: { to: vendor.email, via: "approval_email" },
      });
    }
  }

  return NextResponse.json({ ok: true, emailError });
}
