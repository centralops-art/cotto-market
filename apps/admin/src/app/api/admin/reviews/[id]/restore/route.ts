import { resolveReview } from "@/lib/resolve-review";

/** Keep a review (or restore it, if a report had hidden it). */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return resolveReview((await params).id, "keep");
}
