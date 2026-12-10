import { NextResponse } from "next/server";
import type { AdminSession } from "@/lib/require-admin";

// Claims on flagged reviews and applications (HANDOFF.md §66, migration
// 0093). One admin claims an item, decides it, and the row stays as the
// record of who decided. The database does each step in one transaction.

export const WORK_ITEM_TYPES = ["review", "vendor_application", "driver_application", "family_driver_application"] as const;
export type WorkItemType = (typeof WORK_ITEM_TYPES)[number];

/** An open claim, as the signed-in admin sees it. Null = nobody has it. */
export type ClaimInfo = { mine: boolean; holder: string; claimedAt: string; canTakeOver: boolean } | null;

export type Resolution = { resolution: string; by: string; at: string; reason: string | null };

type WorkItemRow = {
  item_id: string;
  vendor_id: string | null;
  claimed_by: string | null;
  claimed_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution: string | null;
  reason: string | null;
  snapshot: unknown;
};

export async function adminNames(service: AdminSession["service"]): Promise<Map<string, string>> {
  const { data, error } = await service.from("admin_users").select("id, full_name");
  if (error) throw error;
  return new Map(data.map((a) => [a.id, a.full_name]));
}

/** Who decided an item. Decisions from before 0093 by someone who isn't an admin now carry their name. */
export function resolverName(row: Pick<WorkItemRow, "resolved_by" | "snapshot">, names: Map<string, string>): string {
  const actor = (row.snapshot as { actor_name?: unknown } | null)?.actor_name;
  return (row.resolved_by && names.get(row.resolved_by)) || (typeof actor === "string" && actor) || "Unknown admin";
}

/** Open claims and the latest decision for these items, keyed by item id. */
export async function workItemsFor(
  admin: AdminSession,
  type: WorkItemType,
  itemIds: string[]
): Promise<{ claims: Map<string, ClaimInfo>; decisions: Map<string, Resolution> }> {
  const claims = new Map<string, ClaimInfo>();
  const decisions = new Map<string, Resolution>();
  if (!itemIds.length) return { claims, decisions };

  const [{ data: rows, error }, names] = await Promise.all([
    admin.service
      .from("admin_work_items")
      .select("item_id, vendor_id, claimed_by, claimed_at, resolved_by, resolved_at, resolution, reason, snapshot")
      .eq("item_type", type)
      .in("item_id", itemIds)
      .order("claimed_at", { ascending: false }),
    adminNames(admin.service),
  ]);
  if (error) throw error;

  for (const row of rows) {
    if (row.resolved_at) {
      if (!decisions.has(row.item_id)) {
        decisions.set(row.item_id, { resolution: row.resolution ?? "", by: resolverName(row, names), at: row.resolved_at, reason: row.reason });
      }
      continue;
    }
    const mine = row.claimed_by === admin.me.id;
    claims.set(row.item_id, {
      mine,
      holder: (row.claimed_by && names.get(row.claimed_by)) || "a former admin",
      claimedAt: row.claimed_at,
      canTakeOver: !mine && (await canTakeOver(admin, row)),
    });
  }
  return { claims, decisions };
}

async function canTakeOver(admin: AdminSession, row: Pick<WorkItemRow, "claimed_by" | "vendor_id">): Promise<boolean> {
  if (!row.claimed_by) return true;
  if (!row.vendor_id) return false;
  const { data } = await admin.service.rpc("admin_can_take_over", {
    p_admin_id: admin.me.id,
    p_holder_id: row.claimed_by,
    p_vendor_id: row.vendor_id,
  });
  return data === true;
}

/** Turns a claim/resolve database error into a response (codes: see 0093 part 5). */
export function workItemError(error: { code?: string; message: string }): NextResponse {
  const status = { P0002: 404, P0001: 409, "22023": 400 }[error.code ?? ""] ?? 500;
  return NextResponse.json({ error: error.message }, { status });
}

export const RESOLUTION_LABELS: Record<string, string> = {
  restored: "Restored",
  kept: "Kept",
  deleted: "Deleted",
  approved: "Approved",
  rejected: "Rejected",
};

/** Approves or rejects a claimed application; the error response, or null when done. */
export async function resolveApplication(
  admin: AdminSession,
  type: Exclude<WorkItemType, "review">,
  id: string,
  decision: { approve: true } | { approve: false; reason: string }
): Promise<NextResponse | null> {
  const { error } = await admin.service.rpc("admin_resolve_application", {
    p_admin_id: admin.me.id,
    p_item_type: type,
    p_item_id: id,
    p_approve: decision.approve,
    ...(decision.approve ? {} : { p_reason: decision.reason }),
  });
  return error ? workItemError(error) : null;
}
