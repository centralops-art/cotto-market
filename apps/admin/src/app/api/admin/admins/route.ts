import { NextResponse } from "next/server";
import { LEVEL_LABELS } from "@/lib/admin-access";
import { requireAdmin } from "@/lib/require-admin";
import { sendEmail } from "@/lib/resend";
import { adminAuditMetadata, checkAdminChange, newAdminSchema } from "@/lib/save-admin";

/** Adds an admin. A Global Admin can assign any level below their own (a
 * founder, any level); Regional Admin Edit only local admins in their regions. */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const parsed = newAdminSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const { email, ...fields } = parsed.data;

  const checked = await checkAdminChange(admin, null, { ...fields, is_active: true });
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });

  // Sign-in sends its 6-digit code through the magic-link email, which
  // Supabase only uses for an account that already exists: make one now.
  // "Already registered" (a cook or customer) is fine. They still can't sign
  // in without a code sent to this address, then MFA.
  const { error: accountError } = await admin.service.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: checked.values.full_name },
  });
  if (accountError && accountError.code !== "email_exists") {
    return NextResponse.json({ error: `Couldn't set up their sign-in: ${accountError.message}` }, { status: 500 });
  }

  const { data: created, error } = await admin.service
    .from("admin_users")
    .insert({ ...checked.values, email, created_by: admin.me.id })
    .select("*")
    .single();
  if (error) {
    const taken = error.code === "23505";
    return NextResponse.json(
      { error: taken ? "This email already has an admin account (it may be switched off). A Global Admin can change it." : error.message },
      { status: taken ? 409 : 500 }
    );
  }

  await admin.service.from("audit_log").insert({
    actor_profile_id: admin.user.id,
    action: "admin_added",
    target_table: "admin_users",
    target_id: created.id,
    metadata: adminAuditMetadata(created),
  });

  const origin = new URL(request.url).origin;
  const { error: emailError } = await sendEmail({
    to: email,
    subject: "You've been added to Cotto Admin",
    text:
      `Hi ${created.full_name},\n\n${admin.me.full_name} added you to Cotto Admin as ${LEVEL_LABELS[created.level]}.\n\n` +
      `Sign in with this email address at ${origin}/login\n\n` +
      `The first time, you'll set up an authenticator app (such as Google Authenticator or 1Password). You'll need a code from it every time you sign in.`,
  });
  return NextResponse.json({ ok: true, id: created.id, emailError });
}
