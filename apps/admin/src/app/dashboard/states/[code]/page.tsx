import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireGlobalAdmin } from "@/lib/require-admin";
import { StateForm } from "./state-form";

export default async function StateDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const admin = await requireGlobalAdmin();
  if (!admin) redirect("/dashboard");

  const { code: raw } = await params;
  const code = raw.toUpperCase();
  // Service role: admin_notes is hidden from app users (0077) but not from here.
  const { data: state } = await admin.service.from("states").select("*").eq("code", code).maybeSingle();
  if (!state) notFound();

  const [{ data: regions }, { data: kitchens }] = await Promise.all([
    admin.service.from("regions").select("id, name, is_active, zip_codes, time_zone").eq("state", code).order("name"),
    admin.service.from("vendors").select("id, status, zip, state, region_id").is("deleted_at", null).ilike("state", code),
  ]);

  const activeZips = new Set((regions ?? []).filter((r) => r.is_active).flatMap((r) => r.zip_codes));
  const inState = (kitchens ?? []).filter((v) => (v.state ?? "").trim().toUpperCase() === code);
  const waitlisted = inState.filter((v) => v.status === "waitlisted");
  // What opening would do (0078 apply_state_open_change): waitlisted kitchens
  // whose ZIP an active region of this state covers go to pending review.
  const wouldRelease = waitlisted.filter((v) => v.zip && activeZips.has(v.zip.trim())).length;
  const placed = inState.filter((v) => v.region_id && v.status !== "draft" && v.status !== "waitlisted").length;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/states" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to states
      </Link>
      <h1 className="mb-2 mt-4 text-2xl font-bold">
        {state.name} <span className="text-muted-foreground">{state.code}</span>
      </h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {state.is_open ? "Open to kitchens" : "Not open"} · {placed} placed kitchen{placed === 1 ? "" : "s"} ·{" "}
        {waitlisted.length} waitlisted
      </p>

      <section className="mb-8 flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Regions in {state.name}</h2>
        {regions?.length ? (
          regions.map((r) => (
            <Link
              key={r.id}
              href={`/dashboard/regions/${r.id}`}
              className="flex items-center justify-between rounded-lg border border-border p-3 text-sm hover:bg-muted"
            >
              <span className="font-medium">{r.name}</span>
              <span className="text-muted-foreground">
                {r.zip_codes.length} ZIPs · {r.time_zone} · {r.is_active ? "Active" : "Inactive"}
              </span>
            </Link>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            No regions yet. Kitchens here stay waitlisted even when the state is open until a region covers their ZIP.{" "}
            <Link href="/dashboard/regions/new" className="underline">
              Create a region
            </Link>
            .
          </p>
        )}
      </section>

      <StateForm state={state} waitlistedCount={waitlisted.length} wouldRelease={wouldRelease} placedCount={placed} />
    </main>
  );
}
