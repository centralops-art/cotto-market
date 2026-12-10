"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ClaimInfo, Resolution, WorkItemType } from "@/lib/work-items";

/** Shows who is working on a flagged review or application, with Claim /
 * Release / Take over. The decision buttons (`children`) only appear for the
 * admin who holds the claim; the database refuses anyone else's anyway. */
export function ClaimGate({
  itemType,
  itemId,
  claim,
  children,
}: {
  itemType: WorkItemType;
  itemId: string;
  claim: ClaimInfo;
  children: ReactNode;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(action: "claim" | "release") {
    if (action === "claim" && claim && !claim.mine && !window.confirm(`${claim.holder} is working on this. Take it over?`)) return;
    setLoading(true);
    setError(null);
    const res = await fetch("/api/admin/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemType, itemId, action }),
    });
    const result = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    setLoading(false);
    if (result.error) setError(result.error);
    // Refresh on an error too: it usually means someone else got there first.
    router.refresh();
  }

  return (
    <div className="mt-4 rounded-md border border-border bg-muted/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          {!claim ? (
            "Not claimed yet. Claim it to decide."
          ) : (
            <>
              {claim.mine ? "Claimed by you" : `Claimed by ${claim.holder}`}{" "}
              <span className="text-muted-foreground">since {new Date(claim.claimedAt).toLocaleString()}</span>
            </>
          )}
        </p>
        <div className="flex gap-2">
          {!claim && (
            <Button size="sm" disabled={loading} onClick={() => send("claim")}>
              Claim
            </Button>
          )}
          {claim?.mine && (
            <Button size="sm" variant="outline" disabled={loading} onClick={() => send("release")}>
              Release
            </Button>
          )}
          {claim?.canTakeOver && (
            <Button size="sm" variant="outline" disabled={loading} onClick={() => send("claim")}>
              Take over
            </Button>
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      {claim?.mine && children}
    </div>
  );
}

/** "Kitchen application approved by Ana on 12/9": the latest round only. */
export function LastDecision({ what, decision }: { what: string; decision: Resolution | undefined }) {
  if (!decision) return null;
  return (
    <p className="mt-4 text-sm text-muted-foreground">
      {what} last {decision.resolution} by {decision.by} on{" "}
      {new Date(decision.at).toLocaleString()}
    </p>
  );
}
