import Link from "next/link";
import { redirect } from "next/navigation";
import { assignableLevels, canManageAdmins } from "@/lib/admin-access";
import { assignableRegions } from "@/lib/managed-admins";
import { requireAdmin } from "@/lib/require-admin";
import { AdminForm } from "../admin-form";

export default async function NewAdminPage() {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");
  if (!canManageAdmins(admin.me)) redirect("/dashboard");

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/admins" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to admins
      </Link>
      <h1 className="mb-2 mt-4 text-2xl font-bold">{admin.me.level === "global" ? "Add admin" : "Add local admin"}</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        We&apos;ll email them how to sign in. The first time, they set up an authenticator app.
      </p>
      <AdminForm target={null} levels={assignableLevels(admin.me)} regions={await assignableRegions(admin)} />
    </main>
  );
}
