import { createServiceRoleClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";

/** Shared post-authentication gate for both admin sign-in paths (magic-link
 * click via /auth/callback, and the 6-digit code entry on /login). Re-checks
 * admin_users (migration 0093) even though request-login already did before
 * sending the email, and links the account to its admin row: the emailed link
 * or code just proved the address. Access itself is checked on every request
 * (lib/require-admin.ts). The caller signs the session out on an error. */
export async function gateAdminUser(user: User): Promise<{ error: string | null }> {
  if (!user.email) return { error: "no_user" };

  const service = createServiceRoleClient();
  const { data: admin } = await service
    .from("admin_users")
    .select("id, profile_id")
    .eq("email", user.email.toLowerCase())
    .eq("is_active", true)
    .maybeSingle();
  if (!admin) return { error: "not_authorized" };

  if (admin.profile_id !== user.id) {
    const { error } = await service.from("admin_users").update({ profile_id: user.id }).eq("id", admin.id);
    if (error) return { error: "link_failed" };
  }
  return { error: null };
}
