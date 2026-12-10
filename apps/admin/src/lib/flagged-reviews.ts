import type { AdminSession } from "./require-admin";

/** PostgREST `or` filter for every review waiting on an admin: hidden after a
 * report (reviews.is_flagged), or flagged by its own kitchen and still public
 * (an open review_kitchen_flags row, migration 0092). Not limited to anyone's
 * area: apply it to admin_scoped_reviews. */
export async function reviewsToCheckFilter(service: AdminSession["service"]): Promise<string> {
  const { data, error } = await service.from("review_kitchen_flags").select("review_id").is("resolved_at", null);
  if (error) throw error;
  const ids = data.map((f) => f.review_id);
  return ids.length ? `is_flagged.eq.true,id.in.(${ids.join(",")})` : "is_flagged.eq.true";
}
