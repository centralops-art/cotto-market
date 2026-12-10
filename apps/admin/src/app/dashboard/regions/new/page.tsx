import Link from "next/link";
import { redirect } from "next/navigation";
import { requireGlobalAdmin } from "@/lib/require-admin";
import { NewRegionForm } from "./new-region-form";

// The region new ones copy by default (founder decision 6, HANDOFF.md §50).
const TEMPLATE_SLUG = "north-shore-chicago";

export default async function NewRegionPage() {
  const admin = await requireGlobalAdmin();
  if (!admin) redirect("/dashboard");

  const [{ data: regions }, { data: states }] = await Promise.all([
    admin.service.from("regions").select("id, name, slug, state").order("name"),
    admin.service.from("states").select("code, name, time_zone, is_open").order("name"),
  ]);
  const template = regions?.find((r) => r.slug === TEMPLATE_SLUG) ?? regions?.[0];

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/dashboard/regions" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to regions
      </Link>
      <h1 className="mb-2 mt-4 text-2xl font-bold">New region</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Starts with a copy of another region&apos;s settings (dispatch contacts, delivery fees, driver payout, bundling,
        claim windows). Adjust them on the region&apos;s page after creating it. The region is active as soon as it&apos;s
        created. Kitchens are only placed in it once its state is open (see States).
      </p>
      {template ? (
        <NewRegionForm
          regions={(regions ?? []).map(({ id, name }) => ({ id, name }))}
          defaultCopyFromId={template.id}
          states={(states ?? []).map(({ code, name, time_zone, is_open }) => ({ code, name, time_zone, is_open }))}
          defaultState={template.state}
        />
      ) : (
        <p className="text-muted-foreground">There&apos;s no region to copy settings from.</p>
      )}
    </main>
  );
}
