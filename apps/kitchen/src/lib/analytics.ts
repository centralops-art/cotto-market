/** Shape of my_kitchen_stats() (migration 0083) and helpers for showing it. */

export type Bucket = "week" | "month";

export type KitchenStats = {
  vendor_id: string;
  time_zone: string;
  days: number | null;
  bucket: Bucket;
  since: string | null;
  totals: {
    orders: number;
    sales_cents: number;
    avg_order_cents: number;
    pickup_orders: number;
    delivery_orders: number;
  };
  refunded_orders: number;
  series: { period_start: string; orders: number; sales_cents: number }[];
  top_dishes: { name: string; quantity: number; sales_cents: number }[];
  customers: { total: number; new: number; returning: number; repeat: number };
  reviews: { count: number; average: number | null; in_window: number };
  recent_reviews: { rating: number; body: string | null; created_at: string }[];
  favorites: { kitchen: number; dishes: number };
};

export const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
  { days: null, label: "All time" },
] as const;

export type RangeDays = (typeof RANGES)[number]["days"];

/** Weeks for short ranges, months for a year or all time. */
export function bucketFor(days: RangeDays): Bucket {
  return days === null || days > 90 ? "month" : "week";
}

export function formatUsd(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** YYYY-MM-DD for an instant, as a calendar date in the given time zone. */
export function dateInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso)
  );
}

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Start of the week (Monday, as Postgres date_trunc) or month holding ymd. */
export function periodStart(ymd: string, bucket: Bucket): string {
  if (bucket === "month") return `${ymd.slice(0, 7)}-01`;
  const day = new Date(`${ymd}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((day + 6) % 7));
}

function nextPeriod(ymd: string, bucket: Bucket): string {
  if (bucket === "week") return addDays(ymd, 7);
  const [y, m] = ymd.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Every period from the window start (or the first sale, for all time)
 * through today, with zeros for periods that had no orders, so quiet weeks
 * show as gaps instead of disappearing. */
export function fillSeries(stats: KitchenStats, today: string): KitchenStats["series"] {
  const byStart = new Map(stats.series.map((p) => [p.period_start, p]));
  const firstFromData = stats.series[0]?.period_start;
  const from = stats.since ? periodStart(dateInZone(stats.since, stats.time_zone), stats.bucket) : firstFromData;
  if (!from) return [];
  const last = periodStart(today, stats.bucket);
  const out: KitchenStats["series"] = [];
  for (let p = from; p <= last && out.length < 400; p = nextPeriod(p, stats.bucket)) {
    out.push(byStart.get(p) ?? { period_start: p, orders: 0, sales_cents: 0 });
  }
  return out;
}

export function periodLabel(ymd: string, bucket: Bucket): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  return bucket === "month"
    ? d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
    : `Week of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}
