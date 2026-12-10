import type { AdminUser } from "@/lib/admin-access";
import type { AdminSession } from "@/lib/require-admin";

/** Regions `admin` may hand out: all for a Global Admin, their own otherwise. */
export async function assignableRegions(admin: AdminSession) {
  const { data, error } = await admin.service
    .rpc("admin_scoped_regions", admin.scope)
    .select("id, name, zip_codes")
    .order("name");
  if (error) throw error;
  return data;
}

/** Admins shown on the Admins page: everyone for a Global Admin, otherwise
 * the local admins with a ZIP in one of the admin's regions. */
export function isManagedBy(admin: AdminSession, target: AdminUser, regions: { zip_codes: string[] }[]): boolean {
  if (admin.me.level === "global") return true;
  if (admin.me.level !== "regional_edit" || target.level !== "local_view") return false;
  return target.zip_codes.some((z) => regions.some((r) => r.zip_codes.includes(z)));
}
