"use client";

import { useEffect, useRef, useState } from "react";
import { formatUsd, periodLabel, type Bucket, type KitchenStats } from "@/lib/analytics";

// One series, so one color and no legend (the heading names it). Brick from
// the Cotto palette, stepped to #a8322a so it passes the dataviz lightness
// band and 3:1 contrast on the white card.
const BAR = "#a8322a";
const H = 200;
const PAD_LEFT = 56;
const PAD_BOTTOM = 28;
const PAD_TOP = 8;

function niceMax(v: number): number {
  if (v <= 0) return 1000; // $10, so an empty chart still has an axis
  const pow = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= v) ?? 10;
  return step * pow;
}

export function SalesChart({ series, bucket }: { series: KitchenStats["series"]; bucket: Bucket }) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  // Drawn at the container's real width so text and bars stay their true size.
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(640);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBoxW(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = niceMax(Math.max(0, ...series.map((p) => p.sales_cents)));
  // At least 6px per period; wider than the box scrolls sideways.
  const width = Math.max(boxW, series.length * 6 + PAD_LEFT);
  const plotW = width - PAD_LEFT;
  const plotH = H - PAD_BOTTOM - PAD_TOP;
  const slot = series.length ? plotW / series.length : plotW;
  const barW = Math.max(2, Math.min(32, slot - 2)); // 2px surface gap between bars
  const y = (cents: number) => PAD_TOP + plotH - (cents / max) * plotH;
  const ticks = [0, 0.5, 1].map((f) => f * max);
  // Label every period when few, else about 6 evenly spaced.
  const labelEvery = Math.max(1, Math.ceil(series.length / 6));
  const shortLabel = (ymd: string) => {
    const d = new Date(`${ymd}T00:00:00Z`);
    return bucket === "month"
      ? d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })
      : d.toLocaleDateString("en-US", { month: "numeric", day: "numeric", timeZone: "UTC" });
  };
  const hovered = hover !== null ? series[hover] : null;

  return (
    <div>
      <div ref={boxRef} className="relative overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${H}`}
          width={width}
          height={H}
          role="img"
          aria-label={`Sales by ${bucket}. Use the table view for the numbers.`}
          onMouseLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD_LEFT} x2={width} y1={y(t)} y2={y(t)} stroke="#e4d5b8" strokeWidth={1} />
              <text x={PAD_LEFT - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#8a7660">
                {formatUsd(t).replace(".00", "")}
              </text>
            </g>
          ))}
          {series.map((p, i) => {
            const x = PAD_LEFT + i * slot + (slot - barW) / 2;
            const top = y(p.sales_cents);
            const h = PAD_TOP + plotH - top;
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={p.period_start}>
                {h > 0 && (
                  // Rounded top, square at the baseline.
                  <path
                    d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`}
                    fill={BAR}
                    opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                )}
                {/* Hit target: the whole column, bigger than the bar. */}
                <rect
                  x={PAD_LEFT + i * slot}
                  y={PAD_TOP}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
                {i % labelEvery === 0 && (
                  <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="#8a7660">
                    {shortLabel(p.period_start)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hovered && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 rounded-md border border-border bg-card px-3 py-2 text-xs shadow"
            style={{
              left: `${((PAD_LEFT + (hover + 0.5) * slot) / width) * 100}%`,
              transform: hover > series.length / 2 ? "translateX(-105%)" : "translateX(5%)",
            }}
          >
            <p className="font-semibold">{periodLabel(hovered.period_start, bucket)}</p>
            <p>{formatUsd(hovered.sales_cents)} in sales</p>
            <p className="text-muted-foreground">
              {hovered.orders} {hovered.orders === 1 ? "order" : "orders"}
            </p>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => setShowTable((v) => !v)}
        className="mt-2 text-xs font-semibold text-primary underline-offset-2 hover:underline"
        aria-expanded={showTable}
      >
        {showTable ? "Hide table" : "Show as a table"}
      </button>
      {showTable && (
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1 font-semibold">{bucket === "month" ? "Month" : "Week"}</th>
              <th className="py-1 text-right font-semibold">Orders</th>
              <th className="py-1 text-right font-semibold">Sales</th>
            </tr>
          </thead>
          <tbody>
            {series.map((p) => (
              <tr key={p.period_start} className="border-b border-border/60">
                <td className="py-1">{periodLabel(p.period_start, bucket)}</td>
                <td className="py-1 text-right tabular-nums">{p.orders}</td>
                <td className="py-1 text-right tabular-nums">{formatUsd(p.sales_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
