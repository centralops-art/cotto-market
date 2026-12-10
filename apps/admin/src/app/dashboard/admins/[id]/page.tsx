import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { assignableLevels, canManageAdmins, LEVEL_LABELS } from "@/lib/admin-access";
import { assignableRegions, isManagedBy } from "@/lib/managed-admins";
import { requireAdmin } from "@/lib/require-admin";
import { AdminForm } from "../admin-form";

export default async function AdminDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");
  if (!canManageAdmins(admin.me)) redirect("/dashboard");

  const { id } = await params;
  const [regions, { data: target }] = await Promise.all([
    assignableRegions(admin),
    admin.service.from("admin_users").select("*").eq("id", id).maybeSingle(),
  ]);
  if (!target || !isManagedBy(admin, target, regions)) notFound();

  const levels = assignableLevels(admin.me);
  const locked = target.is_founder
    ? "This is a founder account. It always has full access."
    : target.id === admin.me.id
      ? "You can't change your own access."
      : !levels.includes(target.level)
        ? "Only a founder account can change a Global Admin."
        : null;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/admins" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to admins
      </Link>
      <h1 className="mb-1 mt-4 text-2xl font-bold">{target.full_name}</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {target.email} · {LEVEL_LABELS[target.level]}
        {!target.is_active && " · Switched off"}
      </p>
      {locked ? (
        <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">{locked}</p>
      ) : (
        <AdminForm
          target={{
            id: target.id,
            full_name: target.full_name,
            level: target.level,
            region_ids: target.region_ids,
            zip_codes: target.zip_codes,
            is_active: target.is_active,
          }}
          levels={levels}
          regions={regions}
        />
      )}
    </main>
  );
}
