import Link from "next/link";
import { redirect } from "next/navigation";
import { canManageAdmins, LEVEL_LABELS, type AdminUser } from "@/lib/admin-access";
import { assignableRegions, isManagedBy } from "@/lib/managed-admins";
import { requireAdmin, type AdminSession } from "@/lib/require-admin";

export default async function AdminsPage() {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");
  if (!canManageAdmins(admin.me)) redirect("/dashboard");

  const [regions, { data: rows, error }] = await Promise.all([
    assignableRegions(admin),
    admin.service.from("admin_users").select("*").order("level").order("full_name"),
  ]);
  if (error) throw error;
  const admins = rows.filter((a) => isManagedBy(admin, a, regions));
  const signIn = new Map(await Promise.all(admins.map(async (a) => [a.id, await signInStatus(admin, a)] as const)));
  const regionName = new Map(regions.map((r) => [r.id, r.name]));
  const isGlobal = admin.me.level === "global";

  const area = (a: AdminUser) => {
    if (a.level === "global") return "All regions";
    if (a.level === "local_view") return `ZIP ${a.zip_codes.join(", ")}`;
    return a.region_ids.map((id) => regionName.get(id) ?? "Deleted region").join(", ");
  };

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to dashboard
      </Link>
      <div className="mb-2 mt-4 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Admins</h1>
        <Link
          href="/dashboard/admins/new"
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          {isGlobal ? "Add admin" : "Add local admin"}
        </Link>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        {isGlobal
          ? "Everyone who can sign in to this site. All of them need an authenticator app."
          : "Local admins with a ZIP code in your regions. All of them need an authenticator app to sign in."}
      </p>

      <div className="flex flex-col gap-2">
        {admins.length ? (
          admins.map((a) => (
            <Link
              key={a.id}
              href={`/dashboard/admins/${a.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-4 hover:bg-muted"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {a.full_name}
                  {a.id === admin.me.id && <span className="font-normal text-muted-foreground"> (you)</span>}
                </p>
                <p className="truncate text-sm text-muted-foreground">{a.email}</p>
                <p className="text-xs text-muted-foreground">{area(a)}</p>
              </div>
              <div className="text-right text-sm">
                <p>
                  {LEVEL_LABELS[a.level]}
                  {a.is_founder && " (founder)"}
                </p>
                <p className={a.is_active ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
                  {a.is_active ? signIn.get(a.id) : "Switched off"}
                </p>
              </div>
            </Link>
          ))
        ) : (
          <p className="text-muted-foreground">No local admins in your regions yet.</p>
        )}
      </div>
    </main>
  );
}

async function signInStatus(admin: AdminSession, a: AdminUser): Promise<string> {
  if (!a.profile_id) return "Hasn't signed in yet";
  const { data } = await admin.service.auth.admin.getUserById(a.profile_id);
  return data.user?.factors?.some((f) => f.status === "verified") ? "Authenticator set up" : "No authenticator yet";
}
