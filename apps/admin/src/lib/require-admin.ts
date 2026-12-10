import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { parseViewFilter, type AdminUser } from "@/lib/admin-access";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";

type Service = ReturnType<typeof createServiceRoleClient>;

export const VIEW_FILTER_COOKIE = "cotto-admin-view";

/** Arguments for the admin_scoped_* database functions (migration 0093). */
export type ScopeArgs = { p_admin_id: string; p_region_id?: string };

export type AdminSession = {
  user: { id: string; email?: string };
  /** Bypasses RLS: read through admin_scoped_* with `scope` or `view`, never a bare table, for anything regional. */
  service: Service;
  me: AdminUser;
  /** Everything this admin may open or act on. Use it for access checks. */
  scope: ScopeArgs;
  /** What lists and counts show: `scope`, narrowed by a Global Admin's "Show" filter. */
  view: ScopeArgs;
  /** The "Show" filter value in use, "" for none. */
  viewFilter: string;
  /** The admin a Global Admin picked under "Show", to preview their sections. Never use it for access checks. */
  viewedAdmin: AdminUser | null;
};

/** Where a visitor who isn't a fully signed-in admin has to go. */
type Gate = { ok: true; session: Omit<AdminSession, "view" | "viewFilter" | "viewedAdmin"> } | { ok: false; to: "/login" | "/mfa/enroll" | "/mfa/verify" };

/** The one sign-in check: a live session, an active admin account, and MFA
 * completed in this session (AAL2). The emailed code alone only grants AAL1. */
async function gate(): Promise<Gate> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, to: "/login" };

  const service = createServiceRoleClient();
  const { data: me } = await service.from("admin_users").select("*").eq("profile_id", user.id).eq("is_active", true).maybeSingle();
  if (!me) return { ok: false, to: "/login" };

  const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError || aal?.currentLevel !== "aal2") {
    const hasVerifiedFactor = (user.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
    return { ok: false, to: hasVerifiedFactor ? "/mfa/verify" : "/mfa/enroll" };
  }

  return { ok: true, session: { user, service, me, scope: { p_admin_id: me.id } } };
}

/** The signed-in admin, or null. Used by every page and /api/admin/** route,
 * so this is what enforces MFA and switched-off accounts on each request.
 * It does not limit what they may touch: use `scope` / requireScoped* (or
 * requireGlobalAdmin) for that. */
export async function requireAdmin(): Promise<AdminSession | null> {
  const result = await gate();
  if (!result.ok) return null;
  return { ...result.session, ...(await resolveView(result.session.service, result.session.me)) };
}

/** Platform-wide areas: Platform settings, States, Retail delivery fees, new regions. */
export async function requireGlobalAdmin(): Promise<AdminSession | null> {
  const admin = await requireAdmin();
  return admin?.me.level === "global" ? admin : null;
}

/** For the dashboard layout: the admin, or a redirect to the step they're missing. */
export async function requireAdminOrRedirect(): Promise<AdminSession> {
  const result = await gate();
  if (!result.ok) redirect(result.to);
  return { ...result.session, ...(await resolveView(result.session.service, result.session.me)) };
}

async function resolveView(service: Service, me: AdminUser): Promise<Pick<AdminSession, "view" | "viewFilter" | "viewedAdmin">> {
  const everything = { view: { p_admin_id: me.id }, viewFilter: "", viewedAdmin: null };
  if (me.level !== "global") return everything;
  const value = (await cookies()).get(VIEW_FILTER_COOKIE)?.value;
  const filter = parseViewFilter(value);
  if (!filter || !value) return everything;

  // A region or admin that's gone or switched off would show nothing: ignore it.
  if (filter.kind === "region") {
    const { data } = await service.from("regions").select("id").eq("id", filter.id).maybeSingle();
    return data ? { view: { p_admin_id: me.id, p_region_id: filter.id }, viewFilter: value, viewedAdmin: null } : everything;
  }
  const { data } = await service.from("admin_users").select("*").eq("id", filter.id).eq("is_active", true).maybeSingle();
  return data ? { view: { p_admin_id: filter.id }, viewFilter: value, viewedAdmin: data } : everything;
}

// Access checks for one record. False covers both "doesn't exist" and "not
// yours", so callers answer "not found" either way. A failed read is a no.

async function found(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<boolean> {
  const { data, error } = await query;
  return !error && !!data;
}

export function canAccessVendor(admin: AdminSession, vendorId: string): Promise<boolean> {
  return found(admin.service.rpc("admin_scoped_vendors", admin.scope).select("id").eq("id", vendorId).maybeSingle());
}

export function canAccessCustomer(admin: AdminSession, profileId: string): Promise<boolean> {
  return found(admin.service.rpc("admin_scoped_profiles", admin.scope).select("id").eq("id", profileId).maybeSingle());
}

export function canAccessOrder(admin: AdminSession, orderId: string): Promise<boolean> {
  return found(admin.service.rpc("admin_scoped_orders", admin.scope).select("id").eq("id", orderId).maybeSingle());
}

/** Refunds cover the whole order, so every kitchen on it must be in scope. */
export async function canRefundOrder(admin: AdminSession, orderId: string): Promise<boolean> {
  const { data, error } = await admin.service.rpc("admin_order_fully_in_scope", { p_admin_id: admin.me.id, p_order_id: orderId });
  return !error && data === true;
}

export function canViewRegion(admin: AdminSession, regionId: string): Promise<boolean> {
  return found(admin.service.rpc("admin_scoped_regions", admin.scope).select("id").eq("id", regionId).maybeSingle());
}
