import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { requireAdmin } from "@/lib/require-admin";
import { RegionForm } from "./region-form";
import { ZipCodesEditor } from "./zip-codes-editor";

export default async function RegionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");

  const { id } = await params;
  const { data: region } = await admin.service.from("regions").select("*").eq("id", id).single();
  if (!region) notFound();
  const [{ data: others }, { count: vendorCount }] = await Promise.all([
    admin.service.from("regions").select("id, name, zip_codes").neq("id", id).order("name"),
    admin.service.from("vendors").select("id", { count: "exact", head: true }).eq("region_id", id).is("deleted_at", null),
  ]);

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/regions" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to regions
      </Link>
      <h1 className="mb-2 mt-4 text-2xl font-bold">{region.name}</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {region.is_active ? "Active" : "Inactive"} · {region.zip_codes.length} ZIPs · {vendorCount ?? 0} vendors
      </p>

      <ZipCodesEditor regionId={region.id} zipCodes={region.zip_codes} otherRegions={others ?? []} />

      <RegionForm region={region} />
    </main>
  );
}
