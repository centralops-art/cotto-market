import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { resolveApplication } from "@/lib/work-items";
import { sendEmail } from "@/lib/resend";

// Approve a family / team-member driver (migration 0060). Mirrors
// vendor-delivery-profiles/[id]/approve.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;

  const { data: teamDriver, error: fetchError } = await admin.service
    .from("vendor_team_drivers")
    .select("id, status, vendor_team_members(display_name), vendors(storefront_name, email)")
    .eq("id", id)
    .single();
  if (fetchError || !teamDriver) return NextResponse.json({ error: "Family driver not found" }, { status: 404 });

  // Refused unless it's in this admin's area, still pending, and claimed by
  // them. Also sets the status and writes the audit log (migration 0093).
  const refused = await resolveApplication(admin, "family_driver_application", id, { approve: true });
  if (refused) return refused;

  const vendor = teamDriver.vendors as unknown as { storefront_name: string; email: string | null } | null;
  const memberName = (teamDriver.vendor_team_members as unknown as { display_name: string } | null)?.display_name ?? "Your team member";
  let emailError: string | undefined;
  if (vendor?.email) {
    const result = await sendEmail({
      to: vendor.email,
      subject: `${memberName} is approved to deliver for ${vendor.storefront_name}`,
      text: `Good news, ${vendor.storefront_name}! ${memberName} is approved as a family driver. In the Cotto app's Deliveries tab, pick ${memberName} under "Who's delivering?" before claiming an order.`,
    });
    emailError = result.error;
  }

  return NextResponse.json({ ok: true, emailError });
}
