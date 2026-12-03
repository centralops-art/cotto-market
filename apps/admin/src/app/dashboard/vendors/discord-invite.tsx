"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { VENDOR_DISCORD_INVITE_URL } from "@/lib/discord";

/** Email / copy the vendor Discord invite. `compact` is the one-line form
 * used on each row of the vendor list. */
export function DiscordInvite({
  vendorId,
  hasEmail,
  lastSentAt,
  compact = false,
}: {
  vendorId: string;
  hasEmail: boolean;
  lastSentAt: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function send() {
    if (lastSentAt && !window.confirm("This vendor was already sent the Discord invite. Send it again?")) return;
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/admin/vendors/${vendorId}/discord-invite`, { method: "POST" });
    const result = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    setLoading(false);
    if (result.error) return setError(result.error);
    router.refresh();
  }

  async function copy() {
    await navigator.clipboard.writeText(VENDOR_DISCORD_INVITE_URL);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const sentLabel = lastSentAt ? `Discord invite sent ${new Date(lastSentAt).toLocaleDateString()}` : "Discord invite not sent";

  if (compact) {
    return (
      <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
        <div className="flex flex-wrap items-center gap-2">
          {lastSentAt ? (
            <span className="text-xs text-muted-foreground">{sentLabel}</span>
          ) : (
            <Button size="sm" disabled={loading || !hasEmail} onClick={send} title={hasEmail ? undefined : "No email on file"}>
              {loading ? "Sending..." : "Send Discord invite"}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={copy}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-3 border-t border-border pt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Vendor Discord</h2>
        <span className="text-sm text-muted-foreground">{sentLabel}</span>
      </div>
      <p className="text-sm text-muted-foreground">{VENDOR_DISCORD_INVITE_URL}</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-3">
        <Button disabled={loading || !hasEmail} onClick={send}>
          {loading ? "Sending..." : lastSentAt ? "Email invite again" : "Email Discord invite"}
        </Button>
        <Button variant="outline" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      {!hasEmail && <p className="text-sm text-muted-foreground">No email on file: copy the link and send it another way.</p>}
    </div>
  );
}
