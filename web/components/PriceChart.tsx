"use client";
// Price chart for one stock: range buttons, an SVG line/area chart and a
// crosshair that shows the price at any point (mouse, touch or arrow keys).
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useGame } from "@/components/GameProvider";
import { istDateTime, istTime, pct, rupees, signedRupees } from "@/lib/format";
import type { HistoryPoint, HistoryRange, HistoryResponse } from "@/lib/types";
import styles from "./StockPanel.module.css";

const RANGES: { label: string; range: HistoryRange; long: string }[] = [
  { label: "1D", range: "1d", long: "today" },
  { label: "1W", range: "5d", long: "this week" },
  { label: "1M", range: "1mo", long: "this month" },
  { label: "6M", range: "6mo", long: "the last 6 months" },
  { label: "1Y", range: "1y", long: "the last year" },
];

// Responses are cached per symbol and range for 60 seconds.
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; data: HistoryResponse }>();

const H = 220;                         // chart height in px
const PAD = { top: 12, right: 64, bottom: 24, left: 8 };

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const shortDateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const axisNum = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

function pointLabel(t: number, range: HistoryRange): string {
  if (range === "1d") return istTime(t);
  if (range === "5d") return istDateTime(t);
  return dateFmt.format(t);
}
function axisLabel(t: number, range: HistoryRange): string {
  if (range === "1d") return istTime(t);
  return shortDateFmt.format(t);
}

type Res = { key: string; data?: HistoryResponse; error?: string };

export default function PriceChart({ symbol }: { symbol: string }) {
  const { dispatch } = useGame();
  const [range, setRange] = useState<HistoryRange>("1d");
  const [res, setRes] = useState<Res | null>(null);
  const [retry, setRetry] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(600);
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewed = useRef(false);
  const rawId = useId();
  const gradId = `pc-grad-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const key = `${symbol}|${range}`;

  // Load history (from the cache when fresh).
  useEffect(() => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      setRes({ key, data: hit.data });
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/history?symbol=${encodeURIComponent(symbol)}&range=${range}`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = (await r.json()) as HistoryResponse;
        if (!data || !Array.isArray(data.points)) throw new Error("bad data");
        const points = data.points.filter((p) => Number.isFinite(p?.t) && Number.isFinite(p?.c));
        const clean: HistoryResponse = { ...data, points };
        cache.set(key, { at: Date.now(), data: clean });
        setRes({ key, data: clean });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setRes({ key, error: e instanceof Error ? e.message : "failed" });
      });
    return () => ctrl.abort();
  }, [key, symbol, range, retry]);

  // Keep the SVG's coordinate system equal to its real width, so text stays crisp.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const current = res && res.key === key ? res : null;
  const data = current?.data;
  const loading = !current;
  const points: HistoryPoint[] = useMemo(() => data?.points ?? [], [data]);

  // Count one chart view per panel open, once a chart has loaded.
  useEffect(() => {
    if (!viewed.current && points.length > 1) {
      viewed.current = true;
      dispatch({ type: "chart_viewed", symbol });
    }
  }, [points, dispatch, symbol]);

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const base = range === "1d" && data?.prevClose != null ? data.prevClose : points[0].c;
    const last = points[points.length - 1].c;
    let min = Infinity, max = -Infinity;
    for (const p of points) { if (p.c < min) min = p.c; if (p.c > max) max = p.c; }
    const showBase = range === "1d" && data?.prevClose != null;
    if (showBase) { min = Math.min(min, base); max = Math.max(max, base); }
    const span = max - min || Math.max(1, max * 0.01);
    const lo = min - span * 0.08, hi = max + span * 0.08;
    const plotW = Math.max(10, width - PAD.left - PAD.right);
    const plotH = H - PAD.top - PAD.bottom;
    const x = (i: number) => PAD.left + (i / (points.length - 1)) * plotW;
    const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;
    let line = "";
    points.forEach((p, i) => { line += `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.c).toFixed(1)}`; });
    const bottom = PAD.top + plotH;
    const area = `${line}L${x(points.length - 1).toFixed(1)},${bottom}L${x(0).toFixed(1)},${bottom}Z`;
    const ticks = [0, 0.5, 1].map((f) => lo + (hi - lo) * (0.1 + f * 0.8));
    const up = last >= base;
    return { base, last, up, x, y, line, area, ticks, plotW, plotH, bottom, showBase };
  }, [points, data, range, width]);

  const pickIndex = useCallback((clientX: number, target: Element) => {
    if (!geo) return;
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = ((clientX - rect.left) / rect.width) * width;
    const f = (px - PAD.left) / geo.plotW;
    const i = Math.round(Math.max(0, Math.min(1, f)) * (points.length - 1));
    setHover(i);
  }, [geo, width, points.length]);

  const onPointer = (e: PointerEvent<SVGSVGElement>) => pickIndex(e.clientX, e.currentTarget);
  const clearHover = () => setHover(null);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!geo) return;
    const n = points.length;
    let i = hover ?? n - 1;
    const big = Math.max(1, Math.round(n / 10));
    const step = e.shiftKey ? big : 1;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") i = Math.max(0, i - step);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") i = Math.min(n - 1, i + step);
    else if (e.key === "PageDown") i = Math.max(0, i - big);
    else if (e.key === "PageUp") i = Math.min(n - 1, i + big);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = n - 1;
    else if (e.key === "Escape" && hover != null) {
      // Mark it handled first, so the stock panel doesn't also close.
      e.preventDefault();
      e.stopPropagation();
      setHover(null);
      return;
    }
    else return;
    e.preventDefault();
    setHover(i);
  };

  const rangeInfo = RANGES.find((r) => r.range === range)!;
  const change = geo ? geo.last - geo.base : 0;
  const changePct = geo && geo.base ? (change / geo.base) * 100 : 0;
  const tone = geo ? (geo.up ? "up" : "down") : "flat";
  const color = geo?.up ? "var(--up)" : "var(--down)";
  const summary = geo
    ? `Price chart for ${symbol}, ${rangeInfo.long}: ${geo.up ? "up" : "down"} ${pct(changePct)}, from ${rupees(geo.base)} to ${rupees(geo.last)}.`
    : `Price chart for ${symbol}`;

  const hp = hover != null && geo && points[hover] ? points[hover] : null;
  const hx = hp && geo ? geo.x(hover as number) : 0;
  const hy = hp && geo ? geo.y(hp.c) : 0;
  const tipLeft = Math.max(4, Math.min(width - 150, hx - 70));
  // The chart is a slider over the data points: arrow keys move the crosshair.
  const sliderIndex = geo ? Math.min(points.length - 1, Math.max(0, hover ?? points.length - 1)) : 0;
  const sliderText = geo && points[sliderIndex]
    ? `${rupees(points[sliderIndex].c)} at ${pointLabel(points[sliderIndex].t, range)}`
    : undefined;

  return (
    <section className={styles.chartCard} aria-label="Price chart">
      <div className={styles.chartTop}>
        <div className="segmented" role="group" aria-label="Chart time range">
          {RANGES.map((r) => (
            <button key={r.range} type="button" aria-pressed={range === r.range}
              onClick={() => { setRange(r.range); setHover(null); }}>
              {r.label}
            </button>
          ))}
        </div>
        {geo ? (
          <span className={`small num ${tone}`}>
            {signedRupees(change)} ({pct(changePct)}) <span className="muted">{rangeInfo.long}</span>
          </span>
        ) : null}
      </div>

      <div ref={wrapRef} className={styles.chartWrap} style={{ height: H }}
        tabIndex={geo ? 0 : -1}
        onKeyDown={onKey}
        onBlur={clearHover}
        aria-label={geo ? `${summary} Use the left and right arrow keys to read prices.` : undefined}
        role={geo ? "slider" : undefined}
        aria-orientation={geo ? "horizontal" : undefined}
        aria-valuemin={geo ? 0 : undefined}
        aria-valuemax={geo ? points.length - 1 : undefined}
        aria-valuenow={geo ? sliderIndex : undefined}
        aria-valuetext={sliderText}>
        {loading ? (
          <div className={styles.chartState}><span className={styles.spinner} aria-hidden /> Loading chart…</div>
        ) : current?.error ? (
          <div className={styles.chartState} role="alert">
            <span>Couldn&apos;t load the chart right now.</span>
            <button type="button" className="btn btn-sm" onClick={() => { cache.delete(key); setRes(null); setRetry((n) => n + 1); }}>
              Try again
            </button>
          </div>
        ) : !geo ? (
          <div className={styles.chartState}>No chart data for this period yet.</div>
        ) : (
          <>
            <svg viewBox={`0 0 ${width} ${H}`} width="100%" height={H} aria-hidden="true" focusable="false"
              className={styles.chartSvg}
              onPointerMove={onPointer} onPointerDown={onPointer}
              onPointerLeave={clearHover} onPointerCancel={clearHover}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity="0.32" />
                  <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
              </defs>
              {geo.ticks.map((v) => (
                <g key={v}>
                  <line x1={PAD.left} x2={PAD.left + geo.plotW} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--line)" strokeWidth="1" opacity="0.55" />
                  <text x={width - PAD.right + 6} y={geo.y(v) + 4} fill="var(--muted)" fontSize="11">{axisNum.format(v)}</text>
                </g>
              ))}
              {geo.showBase ? (
                <g>
                  <line x1={PAD.left} x2={PAD.left + geo.plotW} y1={geo.y(geo.base)} y2={geo.y(geo.base)}
                    stroke="var(--muted)" strokeWidth="1" strokeDasharray="4 4" opacity="0.8" />
                  <text x={PAD.left + 4} y={geo.y(geo.base) - 4} fill="var(--muted)" fontSize="10">Prev close</text>
                </g>
              ) : null}
              <path d={geo.area} fill={`url(#${gradId})`} />
              <path d={geo.line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <text x={PAD.left} y={H - 6} fill="var(--muted)" fontSize="11">{axisLabel(points[0].t, range)}</text>
              <text x={PAD.left + geo.plotW} y={H - 6} fill="var(--muted)" fontSize="11" textAnchor="end">
                {axisLabel(points[points.length - 1].t, range)}
              </text>
              {hp ? (
                <g pointerEvents="none">
                  <line x1={hx} x2={hx} y1={PAD.top} y2={geo.bottom} stroke="var(--text)" strokeWidth="1" opacity="0.5" />
                  <circle cx={hx} cy={hy} r="4.5" fill={color} stroke="var(--bg)" strokeWidth="2" />
                </g>
              ) : null}
            </svg>
            {hp ? (
              <div className={styles.tooltip} style={{ left: tipLeft }} aria-hidden>
                <strong className="num">{rupees(hp.c)}</strong>
                <span className="tiny muted">{pointLabel(hp.t, range)}</span>
              </div>
            ) : null}
          </>
        )}
      </div>
      <p className="tiny muted" style={{ margin: "6px 0 0" }}>
        {range === "1d" ? "The dashed line is the previous day's closing price. " : ""}
        Move over the chart (or tap and drag) to see the price at any time. Times are in IST.
      </p>
    </section>
  );
}
