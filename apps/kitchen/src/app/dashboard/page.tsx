"use client";

import { VENDOR_RESOURCES_DISCORD_URL } from "@cotto/shared";
import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/components/button";
import { errorMessage } from "@/components/form";
import { STATUS_TEXT } from "@/lib/kitchen-status";
import { useKitchen } from "@/lib/use-kitchen";

export default function OverviewPage() {
  const { data: kitchen, patchKitchen } = useKitchen();
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!kitchen) return null;

  const status = STATUS_TEXT[kitchen.status];
  // Same switch as the app's vendor home: only an approved kitchen moves
  // between live and unpublished; other statuses are Cotto's to change.
  const canToggle = kitchen.status === "active" || kitchen.status === "unpublished";
  const isPublished = kitchen.status === "active";
  // Direct charges (§39): checkout needs a full Stripe account with tax set up.
  const paymentsNeedSetup =
    kitchen.stripe_account_model !== "full" || !kitchen.stripe_tax_ready_at || !kitchen.stripe_charges_enabled;

  async function togglePublish() {
    setError(null);
    setPublishing(true);
    try {
      await patchKitchen({ status: isPublished ? "unpublished" : "active" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Status: {status.label}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {canToggle
                ? isPublished
                  ? "Customers can find and order from you."
                  : "Only you can see your storefront right now."
                : status.detail}
            </p>
          </div>
          {canToggle && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={isPublished} disabled={publishing} onChange={() => void togglePublish()} className="h-5 w-5" />
              Published
            </label>
          )}
        </div>
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      </section>

      {paymentsNeedSetup && (
        <section className="rounded-lg border border-accent bg-accent/10 p-6">
          <h2 className="font-bold">Finish payments setup</h2>
          <p className="mt-1 text-sm">
            Customers can&apos;t check out from your kitchen until your Stripe account and sales tax are set up. Finish it
            in the Cotto app under Payments &amp; Sales Tax.
          </p>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-bold">Storefront</h2>
          <p className="mt-1 text-sm text-muted-foreground">Name, header image, hours, address, team, theme and more.</p>
          <Link href="/dashboard/storefront" className={buttonClass("primary", "mt-4")}>
            Edit storefront
          </Link>
        </section>
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-bold">Menu</h2>
          <p className="mt-1 text-sm text-muted-foreground">Categories, dishes, prices, photos, sold out and hidden dishes.</p>
          <Link href="/dashboard/menu" className={buttonClass("primary", "mt-4")}>
            Edit menu
          </Link>
        </section>
        <section className="rounded-lg border border-border bg-card p-6">
          <h2 className="text-lg font-bold">How your kitchen is doing</h2>
          <p className="mt-1 text-sm text-muted-foreground">Orders, sales, top dishes, customers and reviews.</p>
          <Link href="/dashboard/analytics" className={buttonClass("primary", "mt-4")}>
            See analytics
          </Link>
        </section>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-6">
        <div>
          <h2 className="text-lg font-bold">Vendor Resources</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Find resources for vendors in the Cotto Discord. You need to be a member of the server to open it.
          </p>
        </div>
        <a href={VENDOR_RESOURCES_DISCORD_URL} target="_blank" rel="noopener noreferrer" className={buttonClass("outline")}>
          Open in Discord
        </a>
      </section>
    </div>
  );
}
