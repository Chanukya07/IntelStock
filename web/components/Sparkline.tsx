// Tiny decorative price line with a soft area fill. Scaled to the min/max of
// the values. Shows an empty placeholder box when there is too little data.
import type { CSSProperties } from "react";

const COLORS = { up: "var(--up)", down: "var(--down)", flat: "var(--muted)" } as const;

export default function Sparkline({
  values, width = 96, height = 32, tone,
}: { values: number[]; width?: number; height?: number; tone?: "up" | "down" | "flat" }) {
  const pts = values.filter((v) => Number.isFinite(v));
  const box: CSSProperties = { display: "block", width, height, flexShrink: 0 };

  if (pts.length < 2) {
    return (
      <span
        aria-hidden="true"
        style={{ ...box, borderRadius: 6, border: "1px dashed var(--line)", opacity: 0.6 }}
      />
    );
  }

  const t = tone ?? (pts[pts.length - 1] > pts[0] ? "up" : pts[pts.length - 1] < pts[0] ? "down" : "flat");
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const span = max - min;
  const x = (i: number) => pad + (i / (pts.length - 1)) * w;
  const y = (v: number) => (span === 0 ? pad + h / 2 : pad + (1 - (v - min) / span) * h);

  const line = pts.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(pts.length - 1).toFixed(1)},${height - pad} L${pad},${height - pad} Z`;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ ...box, color: COLORS[t], overflow: "visible" }}
    >
      <path d={area} fill="currentColor" fillOpacity={0.14} stroke="none" />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
