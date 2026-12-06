"use client";

import Link from "next/link";
import { buttonClass } from "@/components/button";
import { STATUS_TEXT } from "@/lib/kitchen-status";
import { useKitchen } from "@/lib/use-kitchen";

export default function OverviewPage() {
  const { data: kitchen } = useKitchen();
  if (!kitchen) return null;
  const status = STATUS_TEXT[kitchen.status];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg font-bold">Status: {status.label}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{status.detail}</p>
      </section>

      <section className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg font-bold">How your kitchen is doing</h2>
        <p className="mt-1 text-sm text-muted-foreground">Orders, sales, top dishes, customers and reviews.</p>
        <Link href="/dashboard/analytics" className={buttonClass("primary", "mt-4")}>
          See analytics
        </Link>
      </section>

      <section className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg font-bold">Storefront and menu</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Editing your storefront and menu here is coming soon. For now, use Edit Storefront and Menu in the Cotto app.
        </p>
      </section>
    </div>
  );
}
