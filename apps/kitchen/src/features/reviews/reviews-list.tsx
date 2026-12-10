"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/button";
import { errorMessage, Field, inputClass } from "@/components/form";
import { supabase } from "@/lib/supabase";
import { FLAG_DETAILS_MAX, FLAG_REASONS, flagFormError, flagReasonText, type FlagReason } from "./flag-reason";

const PAGE_SIZE = 10;

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="text-accent">
      {"★".repeat(rating)}
      <span className="text-muted">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

function FlagForm({ reviewId, onClose }: { reviewId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<FlagReason | "">("");
  const [details, setDetails] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const flag = useMutation({
    mutationFn: async (text: string) => {
      const { error } = await supabase.rpc("report_review", { review_id: reviewId, reason: text });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["kitchen-reviews"] });
      onClose();
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = flagFormError(reason, details);
    setFormError(problem);
    if (problem || !reason) return;
    flag.mutate(flagReasonText(reason, details));
  }

  const error = formError ?? (flag.error ? errorMessage(flag.error) : null);

  return (
    <form onSubmit={submit} className="mt-3 max-w-lg space-y-3 rounded-lg border border-border bg-background p-4">
      <p className="text-muted-foreground">
        Central Ops will check the whole review and either keep it or delete it. Until then customers can still see it and
        it counts toward your rating. You can flag a review once.
      </p>
      <Field label="Reason">
        <select autoFocus value={reason} onChange={(e) => setReason(e.target.value as FlagReason | "")} className={inputClass}>
          <option value="">Pick a reason</option>
          {FLAG_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </Field>
      <Field label={reason === "Something else" ? "Details" : "Details (optional)"}>
        <textarea
          rows={3}
          maxLength={FLAG_DETAILS_MAX}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className={inputClass}
        />
      </Field>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={flag.isPending}>
          {flag.isPending ? "Flagging..." : "Flag review"}
        </Button>
        <Button type="button" variant="ghost" disabled={flag.isPending} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Where a review stands with Central Ops, or null if it can be flagged.
 * Someone else's report hides a review (is_flagged); the kitchen's own flag
 * doesn't (review_kitchen_flags, 0092). */
function reviewStatus(isHidden: boolean, kitchenFlag: { resolved_at: string | null } | null): string | null {
  if (isHidden) return "Reported, hidden while Central Ops checks it";
  if (!kitchenFlag) return null;
  return kitchenFlag.resolved_at ? "Checked by Central Ops and kept" : "Flagged, waiting for Central Ops";
}

/** The kitchen's reviews, newest first, with each dish's rating and a way to
 * flag one for Central Ops (report_review, 0092; the same queue as reports
 * from the app). Read straight from the tables: RLS lets the owner see their
 * hidden reviews, which my_kitchen_stats leaves out. Customer names and other
 * people's report reasons are deliberately not fetched. */
export function ReviewsList({ vendorId }: { vendorId: string }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [flaggingId, setFlaggingId] = useState<string | null>(null);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["kitchen-reviews", vendorId, limit],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // One extra row tells us whether there are more to show.
      const { data, error } = await supabase
        .from("reviews")
        .select("id, rating_overall, body, image_url, created_at, is_flagged, review_items(id, rating, body, menu_items(name)), review_kitchen_flags(resolved_at)")
        .eq("vendor_id", vendorId)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(limit + 1);
      if (error) throw error;
      return { reviews: data.slice(0, limit), hasMore: data.length > limit };
    },
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (error && !data) return <p className="text-sm text-destructive">We couldn&apos;t load your reviews. Try again in a moment.</p>;
  if (!data || data.reviews.length === 0) return <p className="text-sm text-muted-foreground">No reviews yet.</p>;

  return (
    <>
      <ul className="divide-y divide-border">
        {data.reviews.map((r) => {
          const date = new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
          const status = reviewStatus(r.is_flagged, r.review_kitchen_flags);
          return (
            <li key={r.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  <Stars rating={r.rating_overall} /> <span className="text-xs text-muted-foreground">{date}</span>
                </p>
                {status ? (
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{status}</span>
                ) : (
                  flaggingId !== r.id && (
                    <Button
                      type="button"
                      variant="outline"
                      className="px-3 py-1 text-xs"
                      aria-label={`Flag the ${r.rating_overall}-star review from ${date}`}
                      onClick={() => setFlaggingId(r.id)}
                    >
                      Flag
                    </Button>
                  )
                )}
              </div>
              {r.body && <p className="mt-1 whitespace-pre-line break-words">{r.body}</p>}
              {r.image_url && (
                // eslint-disable-next-line @next/next/no-img-element -- user image from storage
                <img src={r.image_url} alt="Photo from the customer" className="mt-2 h-28 w-28 rounded-md object-cover" />
              )}
              {r.review_items.length > 0 && (
                <ul className="mt-2 space-y-1 border-l-2 border-border pl-3">
                  {r.review_items.map((item) => (
                    <li key={item.id}>
                      <span className="font-semibold">{item.menu_items?.name ?? "Dish no longer on your menu"}</span>{" "}
                      <Stars rating={item.rating} />
                      {item.body && <p className="whitespace-pre-line break-words">{item.body}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {flaggingId === r.id && !status && <FlagForm reviewId={r.id} onClose={() => setFlaggingId(null)} />}
            </li>
          );
        })}
      </ul>
      {data.hasMore && (
        <Button type="button" variant="outline" className="mt-3" disabled={isFetching} onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          {isFetching ? "Loading..." : "Show more"}
        </Button>
      )}
    </>
  );
}
