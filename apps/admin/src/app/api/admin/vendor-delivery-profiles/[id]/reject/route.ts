import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/require-admin";
import { resolveApplication } from "@/lib/work-items";
import { sendEmail } from "@/lib/resend";

const bodySchema = z.object({ reason: z.string().trim().min(1, "A reason is required") });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  const { id } = await params;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A rejection reason is required" }, { status: 400 });
  const { reason } = parsed.data;

  const { data: profile, error: profileError } = await admin.service
    .from("vendor_delivery_profiles")
    .select("id, status, vendors(storefront_name, email)")
    .eq("id", id)
    .single();
  if (profileError || !profile) return NextResponse.json({ error: "Delivery profile not found" }, { status: 404 });

  // Refused unless it's in this admin's area, still pending, and claimed by
  // them. Also sets the status and writes the audit log (migration 0093).
  const refused = await resolveApplication(admin, "driver_application", id, { approve: false, reason });
  if (refused) return refused;

  const vendor = profile.vendors as unknown as { storefront_name: string; email: string | null } | null;
  let emailError: string | undefined;
  if (vendor?.email) {
    const result = await sendEmail({
      to: vendor.email,
      subject: "Update on your Cotto delivery partner application",
      text: `Hi ${vendor.storefront_name}, your delivery partner application needs a change before we can approve it:\n\n${reason}\n\nOpen the Cotto app to update and resubmit.`,
    });
    emailError = result.error;
  }

  return NextResponse.json({ ok: true, emailError });
}
