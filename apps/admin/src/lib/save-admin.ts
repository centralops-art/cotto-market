import { z } from "zod";
import { emailSchema } from "@cotto/shared";
import { ADMIN_LEVELS, adminChangeProblem, type AdminUser } from "@/lib/admin-access";
import { parseZips } from "@/lib/region-zips";
import type { AdminSession } from "@/lib/require-admin";

export const adminFieldsSchema = z.object({
  full_name: z.string().trim().min(1, "Enter a name").max(80, "That name is too long"),
  level: z.enum(ADMIN_LEVELS),
  region_ids: z.array(z.string().uuid()).default([]),
  zip_codes: z.union([z.string(), z.array(z.string())]).default([]),
});

export const newAdminSchema = adminFieldsSchema.extend({ email: emailSchema });
export const updateAdminSchema = adminFieldsSchema.extend({ is_active: z.boolean() });

type Fields = z.infer<typeof adminFieldsSchema> & { is_active: boolean };

/** Checks a new or changed admin against the rules and returns the columns to
 * save. Only the scope that fits the level is kept. */
export async function checkAdminChange(
  admin: AdminSession,
  target: AdminUser | null,
  fields: Fields
): Promise<{ error: string } | { values: Pick<AdminUser, "full_name" | "level" | "region_ids" | "zip_codes" | "is_active"> }> {
  const { zips, invalid } = parseZips(fields.zip_codes);
  const isLocal = fields.level === "local_view";
  if (isLocal && invalid.length) return { error: `Not 5-digit ZIP codes: ${invalid.join(", ")}` };

  const { data: regions, error } = await admin.service.from("regions").select("id, zip_codes");
  if (error) return { error: error.message };

  const isRegional = fields.level === "regional_edit" || fields.level === "regional_view";
  const values = {
    full_name: fields.full_name,
    level: fields.level,
    region_ids: isRegional ? Array.from(new Set(fields.region_ids)) : [],
    zip_codes: isLocal ? zips : [],
    is_active: fields.is_active,
  };
  const known = new Set(regions.map((r) => r.id));
  if (values.region_ids.some((id) => !known.has(id))) return { error: "One of those regions no longer exists. Refresh the page." };

  const problem = adminChangeProblem({
    actor: admin.me,
    target,
    next: values,
    actorZips: new Set(regions.filter((r) => admin.me.region_ids.includes(r.id)).flatMap((r) => r.zip_codes)),
    servedZips: new Set(regions.flatMap((r) => r.zip_codes)),
  });
  return problem ? { error: problem } : { values };
}

/** What a change did, for the audit log. */
export function adminAuditMetadata(admin: Pick<AdminUser, "email" | "level" | "region_ids" | "zip_codes" | "is_active">) {
  const { email, level, region_ids, zip_codes, is_active } = admin;
  return { email, level, region_ids, zip_codes, is_active };
}
