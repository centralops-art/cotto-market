import type { Database } from "@cotto/shared";

// Admin permission levels (HANDOFF.md §66, migration 0093). What each level
// may do lives here; which kitchens, orders and reviews it may see is decided
// in the database (admin_scoped_*), so pages and API routes can't disagree.

export type AdminUser = Database["public"]["Tables"]["admin_users"]["Row"];
export type AdminLevel = AdminUser["level"];

export const ADMIN_LEVELS = ["global", "regional_edit", "regional_view", "local_view"] as const satisfies readonly AdminLevel[];

export const LEVEL_LABELS: Record<AdminLevel, string> = {
  global: "Global Admin",
  regional_edit: "Regional Admin Edit",
  regional_view: "Regional Admin View",
  local_view: "Local Admin View",
};

export const LEVEL_DESCRIPTIONS: Record<AdminLevel, string> = {
  global: "Every region and every section.",
  regional_edit: "Their regions only. Can change Region settings and add local admins.",
  regional_view: "Their regions only. Region settings are view only.",
  local_view: "Their ZIP codes only. Region settings are view only.",
};

type Access = Pick<AdminUser, "level" | "region_ids">;

/** Region settings and ZIP lists. Regional admins only edit their own regions. */
export function canEditRegion(admin: Access, regionId: string): boolean {
  return admin.level === "global" || (admin.level === "regional_edit" && admin.region_ids.includes(regionId));
}

/** The Admins page: global admins manage everyone, Regional Admin Edit their local admins. */
export function canManageAdmins(admin: Pick<AdminUser, "level">): boolean {
  return admin.level === "global" || admin.level === "regional_edit";
}

/** Levels `actor` may give someone. Only a founder account can add a global admin. */
export function assignableLevels(actor: Pick<AdminUser, "level" | "is_founder">): AdminLevel[] {
  if (actor.level === "regional_edit") return ["local_view"];
  if (actor.level !== "global") return [];
  return actor.is_founder ? [...ADMIN_LEVELS] : ADMIN_LEVELS.filter((l) => l !== "global");
}

export type AdminChange = Pick<AdminUser, "level" | "region_ids" | "zip_codes" | "is_active">;

/**
 * Why `actor` may not create (`target` null) or change an admin to `next`, or
 * null when it's fine.
 * @param actorZips every ZIP in the actor's regions (unused for global admins)
 * @param servedZips every ZIP in any region
 */
export function adminChangeProblem({
  actor,
  target,
  next,
  actorZips,
  servedZips,
}: {
  actor: Pick<AdminUser, "id" | "level" | "is_founder">;
  target: (Pick<AdminUser, "id" | "is_founder"> & AdminChange) | null;
  next: AdminChange;
  actorZips: ReadonlySet<string>;
  servedZips: ReadonlySet<string>;
}): string | null {
  if (!canManageAdmins(actor)) return "You can't manage admins.";

  const accessChanged =
    !target ||
    target.level !== next.level ||
    target.is_active !== next.is_active ||
    !sameItems(target.region_ids, next.region_ids) ||
    !sameItems(target.zip_codes, next.zip_codes);
  if (target && accessChanged) {
    if (target.is_founder) return "A founder account can't be changed.";
    if (target.id === actor.id) return "You can't change your own access.";
  }
  if (target?.level === "global" && !actor.is_founder && target.id !== actor.id) {
    return "Only a founder account can change a Global Admin.";
  }
  if (target && actor.level === "regional_edit" && target.level !== "local_view") {
    return "You can only manage local admins.";
  }
  if (accessChanged && !assignableLevels(actor).includes(next.level)) {
    return next.level === "global" ? "Only a founder account can add a Global Admin." : "You can only assign Local Admin View.";
  }

  const isRegional = next.level === "regional_edit" || next.level === "regional_view";
  if (isRegional && next.region_ids.length === 0) return "Choose at least one region.";
  if (next.level === "local_view" && next.zip_codes.length === 0) return "Add at least one ZIP code.";

  const before = target?.zip_codes ?? [];
  const added = next.zip_codes.filter((z) => !before.includes(z));
  const removed = before.filter((z) => !next.zip_codes.includes(z));
  const unserved = added.filter((z) => !servedZips.has(z));
  if (unserved.length) return `Not in any region: ${unserved.join(", ")}`;

  if (actor.level === "regional_edit") {
    // Switching someone off takes away every ZIP they have.
    const touched = [...added, ...removed, ...(target && target.is_active !== next.is_active ? before : [])];
    const outside = Array.from(new Set(touched.filter((z) => !actorZips.has(z)))).sort();
    if (outside.length) return `Outside your regions: ${outside.join(", ")}. Ask a Global Admin.`;
  }
  return null;
}

function sameItems(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** The Global Admin's "Show" filter: "region:<id>", "admin:<id>" or "" for everything. */
export type ViewFilter = { kind: "region" | "admin"; id: string };

export function parseViewFilter(value: string | null | undefined): ViewFilter | null {
  const m = /^(region|admin):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(value ?? "");
  return m ? { kind: m[1] as ViewFilter["kind"], id: m[2] } : null;
}
