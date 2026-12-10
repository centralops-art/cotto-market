import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { canEditRegion } from "@/lib/admin-access";
import { canViewRegion, requireAdmin } from "@/lib/require-admin";
import { RegionForm } from "./region-form";
import { ZipCodesEditor } from "./zip-codes-editor";

export default async function RegionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  const { id } = await params;
  if (!(await canViewRegion(admin, id))) notFound();
  const canEdit = canEditRegion(admin.me, id);
  const { data: region } = await admin.service.from("regions").select("*").eq("id", id).single();
  if (!region) notFound();
  const [{ data: others }, { count: vendorCount }, { data: states }] = await Promise.all([
    admin.service.from("regions").select("id, name, zip_codes").neq("id", id).order("name"),
    admin.service.from("vendors").select("id", { count: "exact", head: true }).eq("region_id", id).is("deleted_at", null),
    admin.service.from("states").select("code, name, time_zone, is_open").order("name"),
  ]);
  // ZIPs can only be moved to a region this admin can also edit.
  const moveTargets = (others ?? []).filter((r) => canEditRegion(admin.me, r.id));
  const regionState = states?.find((s) => s.code === region.state);

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/regions" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to regions
      </Link>
      <h1 className="mb-2 mt-4 text-2xl font-bold">{region.name}</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {region.is_active ? "Active" : "Inactive"} · {regionState?.name ?? region.state}
        {regionState && !regionState.is_open ? " (state not open)" : ""} · {region.time_zone} · {region.zip_codes.length} ZIPs ·{" "}
        {vendorCount ?? 0} vendors
      </p>

      {!canEdit && (
        <p className="mb-6 rounded-md bg-muted p-3 text-sm text-muted-foreground">
          View only. Ask a Global Admin if something here needs to change.
        </p>
      )}

      <ZipCodesEditor regionId={region.id} zipCodes={region.zip_codes} otherRegions={moveTargets} readOnly={!canEdit} />

      <RegionForm
        readOnly={!canEdit}
        region={region}
        states={(states ?? []).map(({ code, name, time_zone }) => ({ code, name, time_zone }))}
        vendorCount={vendorCount ?? 0}
      />
    </main>
  );
}
