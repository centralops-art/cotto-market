import Link from "next/link";
import { redirect } from "next/navigation";
import { ClaimGate } from "@/components/claim-gate";
import { reviewsToCheckFilter } from "@/lib/flagged-reviews";
import { requireAdmin, type AdminSession } from "@/lib/require-admin";
import { cn } from "@/lib/utils";
import { adminNames, RESOLUTION_LABELS, resolverName, workItemsFor } from "@/lib/work-items";
import { ReviewActions } from "./review-actions";

const HISTORY_LIMIT = 100;

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");
  const resolved = (await searchParams).tab === "resolved";

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        &larr; Back to dashboard
      </Link>
      <h1 className="mb-4 mt-4 text-2xl font-bold">Flagged reviews</h1>
      <nav className="mb-6 flex gap-2 border-b border-border pb-3">
        {[
          { href: "/dashboard/reviews", label: "To check", active: !resolved },
          { href: "/dashboard/reviews?tab=resolved", label: "Resolved", active: resolved },
        ].map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn("rounded-md px-3 py-1.5 text-sm", tab.active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {resolved ? <ResolvedReviews admin={admin} /> : <OpenReviews admin={admin} />}
    </main>
  );
}

async function OpenReviews({ admin }: { admin: AdminSession }) {
  const { data: reviews, error } = await admin.service
    .rpc("admin_scoped_reviews", admin.view)
    .select("id, rating_overall, body, image_url, is_flagged, flagged_reason, created_at, vendors(storefront_name), profiles(full_name), review_kitchen_flags(reason, resolved_at)")
    .or(await reviewsToCheckFilter(admin.service))
    .order("created_at", { ascending: false });
  if (error) throw error;
  const { claims } = await workItemsFor(admin, "review", reviews.map((r) => r.id));

  if (!reviews.length) return <p className="text-muted-foreground">No flagged reviews.</p>;
  return (
    <div className="flex flex-col gap-4">
      {reviews.map((review) => (
        <div key={review.id} className="rounded-lg border border-border p-4">
          <div className="flex items-center justify-between">
            <p className="font-medium">{review.vendors?.storefront_name ?? "Unknown vendor"}</p>
            <p className="text-sm text-muted-foreground">{review.rating_overall} / 5</p>
          </div>
          <p className="text-sm text-muted-foreground">
            by {review.profiles?.full_name ?? "Unknown customer"} &middot; {new Date(review.created_at).toLocaleDateString()}
          </p>
          {review.body && <p className="mt-2 text-sm">{review.body}</p>}
          {review.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={review.image_url} alt="Review attachment" className="mt-2 max-h-48 rounded-md" />
          )}
          {review.is_flagged && (
            <p className="mt-2 rounded-md bg-destructive/10 p-2 text-sm text-destructive">
              Flagged: {review.flagged_reason ?? "No reason given"}
            </p>
          )}
          {review.review_kitchen_flags && !review.review_kitchen_flags.resolved_at && (
            <p className="mt-2 rounded-md bg-amber-100 p-2 text-sm text-amber-900">
              Flagged by the kitchen: {review.review_kitchen_flags.reason ?? "No reason given"}
            </p>
          )}
          <p className="mt-2 text-sm text-muted-foreground">
            {review.is_flagged ? "Hidden from customers until you decide." : "Customers can still see this review."}
          </p>
          <ClaimGate itemType="review" itemId={review.id} claim={claims.get(review.id) ?? null}>
            <ReviewActions reviewId={review.id} isHidden={review.is_flagged} />
          </ClaimGate>
        </div>
      ))}
    </div>
  );
}

type Snapshot = {
  customer_profile_id?: string;
  rating_overall?: number;
  body?: string;
  flagged_reason?: string;
  kitchen_flag_reason?: string;
};

/** Every decided flag: what was decided, by whom, and the review as it was
 * then (kept with the decision, since a deleted review is gone). */
async function ResolvedReviews({ admin }: { admin: AdminSession }) {
  const { data: rows, error } = await admin.service
    .rpc("admin_scoped_work_items", admin.view)
    .select("id, resolution, resolved_at, resolved_by, snapshot, vendors(storefront_name)")
    .eq("item_type", "review")
    .not("resolved_at", "is", null)
    .order("resolved_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  if (error) throw error;
  if (!rows.length) return <p className="text-muted-foreground">No resolved reviews yet.</p>;

  const snapshots = rows.map((r) => r.snapshot as Snapshot);
  const customerIds = Array.from(new Set(snapshots.flatMap((s) => s.customer_profile_id ?? [])));
  const [names, { data: customers }] = await Promise.all([
    adminNames(admin.service),
    customerIds.length ? admin.service.from("profiles").select("id, full_name").in("id", customerIds) : { data: [] },
  ]);
  const customerName = new Map((customers ?? []).map((c) => [c.id, c.full_name]));

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, i) => {
        const s = snapshots[i];
        return (
          <div key={row.id} className="rounded-lg border border-border p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{row.vendors?.storefront_name ?? "Kitchen not recorded"}</p>
              <p>
                {RESOLUTION_LABELS[row.resolution ?? ""] ?? row.resolution} by {resolverName(row, names)}
                <span className="text-muted-foreground"> &middot; {row.resolved_at && new Date(row.resolved_at).toLocaleString()}</span>
              </p>
            </div>
            {s.rating_overall ? (
              <>
                <p className="mt-1 text-muted-foreground">
                  {s.rating_overall} / 5 by {(s.customer_profile_id && customerName.get(s.customer_profile_id)) || "Unknown customer"}
                </p>
                {s.body && <p className="mt-2">{s.body}</p>}
                {s.flagged_reason && <p className="mt-2 text-muted-foreground">Flagged: {s.flagged_reason}</p>}
                {s.kitchen_flag_reason && <p className="mt-2 text-muted-foreground">Flagged by the kitchen: {s.kitchen_flag_reason}</p>}
              </>
            ) : (
              <p className="mt-1 text-muted-foreground">Decided before review details were kept.</p>
            )}
          </div>
        );
      })}
      {rows.length === HISTORY_LIMIT && <p className="text-sm text-muted-foreground">Showing the latest {HISTORY_LIMIT}.</p>}
    </div>
  );
}
