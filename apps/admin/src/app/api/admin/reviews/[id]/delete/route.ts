import { resolveReview } from "@/lib/resolve-review";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return resolveReview((await params).id, "delete");
}
