import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { resolveApplication } from "@/lib/work-items";
import { sendEmail } from "@/lib/resend";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;

  const { data: profile, error: profileError } = await admin.service
    .from("vendor_delivery_profiles")
    .select("id, status, vendors(storefront_name, email)")
    .eq("id", id)
    .single();
  if (profileError || !profile) return NextResponse.json({ error: "Delivery profile not found" }, { status: 404 });

  // Refused unless it's in this admin's area, still pending, and claimed by
  // them. Also sets the status and writes the audit log (migration 0093).
  const refused = await resolveApplication(admin, "driver_application", id, { approve: true });
  if (refused) return refused;

  const vendor = profile.vendors as unknown as { storefront_name: string; email: string | null } | null;
  let emailError: string | undefined;
  if (vendor?.email) {
    const result = await sendEmail({
      to: vendor.email,
      subject: "Your Cotto delivery partner application was approved",
      text: `Good news, ${vendor.storefront_name}! Your delivery partner application was approved. Open the Cotto app -- the Deliveries tab is now available.`,
    });
    emailError = result.error;
  }

  return NextResponse.json({ ok: true, emailError });
}
