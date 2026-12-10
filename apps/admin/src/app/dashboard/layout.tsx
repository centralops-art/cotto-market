import { ViewFilter } from "@/components/view-filter";
import { LEVEL_LABELS } from "@/lib/admin-access";
import { requireAdminOrRedirect, type AdminSession } from "@/lib/require-admin";

/** Every /dashboard/** page fetches fresh from Supabase on every request --
 * this data changes from outside this browser session constantly (a vendor
 * resubmitting from the mobile app, another admin acting elsewhere), so a
 * cached snapshot is actively wrong, not just stale. Discovered during Phase
 * 7 gate testing: reject -> resubmit (from mobile) -> revisit the vendor
 * detail page in this same browser session showed the pre-reject render,
 * hiding the new Approve/Reject buttons. Applies to the whole /dashboard/**
 * segment from this single layout. */
export const dynamic = "force-dynamic";

/** Sends anyone who isn't a signed-in, active admin with MFA done in this
 * session to the step they're missing (login, MFA setup or MFA code). Next.js
 * keeps a layout mounted while moving between pages, so each page also calls
 * requireAdmin() itself; that check and the one in every /api/admin/** route
 * are the same one (lib/require-admin.ts). */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminOrRedirect();

  return (
    <>
      <div className="border-b border-border bg-muted/40 print:hidden">
        <div className={`mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-2 text-sm ${admin.viewFilter ? "font-medium" : ""}`}>
          {admin.me.level === "global" ? <GlobalFilter admin={admin} /> : <AreaLabel admin={admin} />}
          {admin.viewedAdmin && (
            <p className="font-normal text-muted-foreground">
              Previewing {admin.viewedAdmin.full_name}&apos;s sections and data. You still have full access.
            </p>
          )}
        </div>
      </div>
      {children}
    </>
  );
}

async function GlobalFilter({ admin }: { admin: AdminSession }) {
  const [{ data: regions }, { data: admins }] = await Promise.all([
    admin.service.from("regions").select("id, name").order("name"),
    admin.service.from("admin_users").select("id, full_name, level").eq("is_active", true).neq("level", "global").order("full_name"),
  ]);
  return (
    <ViewFilter
      value={admin.viewFilter}
      regions={(regions ?? []).map((r) => ({ value: `region:${r.id}`, label: r.name }))}
      admins={(admins ?? []).map((a) => ({ value: `admin:${a.id}`, label: `${a.full_name} (${LEVEL_LABELS[a.level]})` }))}
    />
  );
}

async function AreaLabel({ admin }: { admin: AdminSession }) {
  let area: string;
  if (admin.me.level === "local_view") {
    area = `ZIP ${admin.me.zip_codes.join(", ")}`;
  } else {
    const { data: regions } = await admin.service.rpc("admin_scoped_regions", admin.scope).select("name").order("name");
    area = (regions ?? []).map((r) => r.name).join(", ");
  }
  return (
    <p>
      {LEVEL_LABELS[admin.me.level]} <span className="text-muted-foreground">· {area}</span>
    </p>
  );
}
