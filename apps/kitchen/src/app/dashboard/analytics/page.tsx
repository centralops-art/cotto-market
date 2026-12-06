"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SalesChart } from "@/components/sales-chart";
import {
  bucketFor,
  dateInZone,
  fillSeries,
  formatUsd,
  RANGES,
  type KitchenStats,
  type RangeDays,
} from "@/lib/analytics";
import { supabase } from "@/lib/supabase";
import { useKitchen } from "@/lib/use-kitchen";
import { cn } from "@/lib/utils";

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Card({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-border bg-card p-5", className)}>
      <h2 className="mb-3 font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} out of 5 stars`} className="text-accent">
      {"★".repeat(rating)}
      <span className="text-muted">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export default function AnalyticsPage() {
  const { data: kitchen } = useKitchen();
  const [days, setDays] = useState<RangeDays>(30);
  const bucket = bucketFor(days);

  const { data: stats, isLoading, error } = useQuery({
    queryKey: ["kitchen-stats", kitchen?.id, days],
    enabled: !!kitchen,
    queryFn: async () => {
      // null p_days means all time; the generated types don't mark the
      // argument nullable, hence the cast.
      const { data, error } = await supabase.rpc("my_kitchen_stats", { p_days: days as number, p_bucket: bucket });
      if (error) throw error;
      return data as unknown as KitchenStats | null;
    },
  });

  const rangeLabel = RANGES.find((r) => r.days === days)?.label.toLowerCase() ?? "";
  const inRange = days === null ? "all time" : `last ${rangeLabel}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Analytics</h2>
        <div role="group" aria-label="Date range" className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {RANGES.map((r) => (
            <button
              key={r.label}
              type="button"
              onClick={() => setDays(r.days)}
              aria-pressed={days === r.days}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-semibold",
                days === r.days ? "bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading && <p className="text-muted-foreground">Loading...</p>}
      {error && <p className="text-destructive">We couldn&apos;t load your numbers. Try again in a moment.</p>}

      {stats && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Sales" value={formatUsd(stats.totals.sales_cents)} sub={`Food sales, ${inRange}`} />
            <Tile label="Orders" value={String(stats.totals.orders)} sub={`${stats.totals.pickup_orders} pickup · ${stats.totals.delivery_orders} delivery`} />
            <Tile label="Average order" value={formatUsd(stats.totals.avg_order_cents)} />
            <Tile
              label="Rating"
              value={stats.reviews.average !== null ? `${Number(stats.reviews.average).toFixed(1)} / 5` : "No reviews"}
              sub={`${stats.reviews.count} ${stats.reviews.count === 1 ? "review" : "reviews"} in total`}
            />
          </div>

          <Card title={`Sales by ${bucket}`}>
            {stats.totals.orders === 0 ? (
              <p className="text-sm text-muted-foreground">No orders in this period yet.</p>
            ) : (
              <SalesChart series={fillSeries(stats, dateInZone(new Date().toISOString(), stats.time_zone))} bucket={bucket} />
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Top dishes">
              {stats.top_dishes.length === 0 ? (
                <p className="text-sm text-muted-foreground">No dishes sold in this period yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-1 font-semibold">Dish</th>
                      <th className="py-1 text-right font-semibold">Sold</th>
                      <th className="py-1 text-right font-semibold">Sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.top_dishes.map((d) => (
                      <tr key={d.name} className="border-b border-border/60">
                        <td className="py-1.5">{d.name}</td>
                        <td className="py-1.5 text-right tabular-nums">{d.quantity}</td>
                        <td className="py-1.5 text-right tabular-nums">{formatUsd(d.sales_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card title="Customers">
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">Ordered ({inRange})</dt>
                  <dd className="text-xl font-bold tabular-nums">{stats.customers.total}</dd>
                </div>
                {days !== null && (
                  <>
                    <div>
                      <dt className="text-muted-foreground">First order with you</dt>
                      <dd className="text-xl font-bold tabular-nums">{stats.customers.new}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Came back</dt>
                      <dd className="text-xl font-bold tabular-nums">{stats.customers.returning}</dd>
                    </div>
                  </>
                )}
                <div>
                  <dt className="text-muted-foreground">Ordered 2+ times</dt>
                  <dd className="text-xl font-bold tabular-nums">{stats.customers.repeat}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Favorited your kitchen</dt>
                  <dd className="text-xl font-bold tabular-nums">{stats.favorites.kitchen}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Dish favorites</dt>
                  <dd className="text-xl font-bold tabular-nums">{stats.favorites.dishes}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted-foreground">Counts only. Favorites are as of today.</p>
            </Card>
          </div>

          <Card title="Recent reviews">
            {stats.recent_reviews.length === 0 ? (
              <p className="text-sm text-muted-foreground">No reviews yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {stats.recent_reviews.map((r) => (
                  <li key={r.created_at} className="py-2 text-sm">
                    <Stars rating={r.rating} />{" "}
                    <span className="text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </span>
                    {r.body && <p className="mt-1">{r.body}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <p className="text-xs text-muted-foreground">
            Sales are food subtotals before tax and fees, from paid orders. {stats.refunded_orders}{" "}
            {stats.refunded_orders === 1 ? "order was" : "orders were"} refunded in this period and {stats.refunded_orders === 1 ? "isn't" : "aren't"} counted.
            Dates are in your region&apos;s time zone.
          </p>
        </>
      )}
    </div>
  );
}
