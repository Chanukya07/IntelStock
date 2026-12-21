"use client";
// Market tab: Nifty 50 summary, market status, and the list of stocks to explore.
import TickNumber from "./TickNumber";
import { useId, useMemo, useState } from "react";
import { useGame } from "@/components/GameProvider";
import Sparkline from "@/components/Sparkline";
import TutorialCard from "@/components/TutorialCard";
import { SECTORS, STOCKS, type Sector, type StockInfo } from "@/lib/stocks";
import { count, istTime, pct, rupees, signedRupees, toneOf } from "@/lib/format";
import styles from "./MarketTab.module.css";

type SortKey = "popular" | "gainers" | "losers" | "price" | "name";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "popular", label: "Popular" },
  { key: "gainers", label: "Top gainers" },
  { key: "losers", label: "Top losers" },
  { key: "price", label: "Price: high to low" },
  { key: "name", label: "Name: A to Z" },
];

const SECTOR_COUNTS: Record<string, number> = STOCKS.reduce<Record<string, number>>((acc, s) => {
  acc[s.sector] = (acc[s.sector] ?? 0) + 1;
  return acc;
}, {});

const pts2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const points = (n: number) => pts2.format(n);
const arrow = (n: number) => (n > 0 ? "▲" : n < 0 ? "▼" : "•");

/** Sort helper: stocks without a price always go to the end. */
function byNumber(a: number | undefined, b: number | undefined, dir: 1 | -1) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return (a - b) * dir;
}

export default function MarketTab() {
  const {
    state, quotes, index, market, pricesAt, priceError, loadingPrices, refreshPrices, selectStock,
    tutorialHidden, pricesStale,
  } = useGame();
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState<Sector | "All">("All");
  const [sort, setSort] = useState<SortKey>("popular");
  const searchId = useId();
  const sortId = useId();

  const hasQuotes = Object.keys(quotes).length > 0;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = STOCKS.filter((s) =>
      (sector === "All" || s.sector === sector) &&
      (!q || s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)),
    );
    if (sort === "popular") return filtered;
    const sorted = [...filtered];
    const pctOf = (s: StockInfo) => quotes[s.symbol]?.changePct;
    const priceOf = (s: StockInfo) => quotes[s.symbol]?.price;
    if (sort === "gainers") sorted.sort((a, b) => byNumber(pctOf(a), pctOf(b), -1));
    else if (sort === "losers") sorted.sort((a, b) => byNumber(pctOf(a), pctOf(b), 1));
    else if (sort === "price") sorted.sort((a, b) => byNumber(priceOf(a), priceOf(b), -1));
    else sorted.sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
    return sorted;
  }, [query, sector, sort, quotes]);

  const breadth = useMemo(() => {
    let up = 0, down = 0;
    for (const s of STOCKS) {
      const c = quotes[s.symbol]?.change;
      if (c == null) continue;
      if (c > 0) up++;
      else if (c < 0) down++;
    }
    return { up, down };
  }, [quotes]);

  const filtersActive = query.trim() !== "" || sector !== "All";
  const clearFilters = () => { setQuery(""); setSector("All"); };
  const showSkeleton = !hasQuotes && !priceError;

  return (
    <div className="stack">
      {!state.tutorial.done && !tutorialHidden ? <TutorialCard compact /> : null}

      {/* Nifty 50 + market status */}
      <section className={`card ${styles.hero}`} aria-labelledby="nifty-title">
        <div className={styles.heroMain}>
          <div className="stack-sm">
            <div className="card-title" id="nifty-title">Nifty 50 index</div>
            {index ? (
              <div className="row">
                <TickNumber className="big-number" value={index.price} text={points(index.price)} />
                <span className={`pill ${index.change > 0 ? "chip-up" : index.change < 0 ? "chip-down" : ""} ${styles.chip}`}>
                  <span aria-hidden="true">{arrow(index.change)}</span>{" "}
                  {index.change > 0 ? "+" : index.change < 0 ? "−" : ""}{points(Math.abs(index.change))} ({pct(index.changePct)})
                </span>
              </div>
            ) : priceError || hasQuotes ? (
              <span className="big-number muted">—</span>
            ) : (
              <div className={styles.skelBig} aria-hidden="true" />
            )}
          </div>
          {index && (
            <Sparkline values={index.spark} width={140} height={48} tone={toneOf(index.change)} />
          )}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          The Nifty 50 tracks 50 large companies on the NSE, weighted by size. If it is up,
          its biggest stocks gained overall, though some can still be down.
        </p>
        <div className={styles.statusRow}>
          <div className="row" style={{ gap: 8 }}>
            <span className={`market-dot ${market?.open ? "open" : ""}`} aria-hidden="true" />
            <span className="small">
              <strong>{market ? market.label : "Checking market…"}</strong>
              {market && <span className="muted"> · {market.detail}</span>}
            </span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {pricesStale ? <span className="pill pill-gold">Prices may be out of date</span> : null}
            <span className="tiny muted">
              {pricesAt
                ? <>Prices as of {istTime(pricesAt)} IST · may be delayed a few minutes</>
                : "Loading live prices…"}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => { void refreshPrices(); }}
              disabled={loadingPrices}
            >
              <span aria-hidden="true" className={loadingPrices ? styles.spin : undefined}>↻</span>
              {loadingPrices ? "Refreshing" : "Refresh"}
            </button>
          </div>
        </div>
        {hasQuotes && (
          <div className={`tiny muted ${styles.breadth}`}>
            Today so far: <span className="up">{breadth.up} up</span> · <span className="down">{breadth.down} down</span> out of {STOCKS.length} stocks
          </div>
        )}
      </section>

      {/* Beginner tip */}
      <div className="callout small">
        <strong>Tip:</strong> <span className="up">Green</span> means the price is up from
        yesterday&apos;s closing price. <span className="down">Red</span> means it is down. Tap any
        stock to learn more and practise a trade.
      </div>

      {/* Price error */}
      {priceError && (
        <div className={`callout callout-warn ${styles.errorBox}`} role="alert">
          <span className="small">{priceError}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => { void refreshPrices(); }}
            disabled={loadingPrices}
          >
            {loadingPrices ? "Retrying…" : "Retry"}
          </button>
        </div>
      )}

      {/* Controls */}
      <section className={`card card-tight ${styles.controls}`} aria-label="Find stocks">
        <div className={styles.controlRow}>
          <div className={styles.searchWrap}>
            <label htmlFor={searchId} className={styles.srOnly}>Search stocks by name or symbol</label>
            <span className={styles.searchIcon} aria-hidden="true">⌕</span>
            <input
              id={searchId}
              type="search"
              className={`input ${styles.search}`}
              placeholder="Search e.g. Infosys or TCS"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className={styles.sortWrap}>
            <label htmlFor={sortId} className="tiny muted">Sort</label>
            <select
              id={sortId}
              className={`select ${styles.sort}`}
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
            >
              {SORTS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <div className={styles.chips} role="group" aria-label="Filter by sector">
          {(["All", ...SECTORS] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={styles.chipBtn}
              aria-pressed={sector === s}
              onClick={() => setSector(s)}
            >
              {s}
              <span className={styles.chipCount}>{s === "All" ? STOCKS.length : SECTOR_COUNTS[s]}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Stock list */}
      <section aria-labelledby="stocks-title" className="stack-sm">
        <div className="spread">
          <h2 id="stocks-title" style={{ margin: 0 }}>Stocks</h2>
          <span className="tiny muted" aria-live="polite">
            {filtersActive ? `Showing ${list.length} of ${STOCKS.length}` : `${STOCKS.length} stocks`}
          </span>
        </div>

        {showSkeleton ? (
          <ul className={styles.list} aria-busy="true" aria-label="Loading stocks">
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i} className={styles.skelRow} aria-hidden="true">
                <div className="stack-sm" style={{ flex: 1, gap: 6 }}>
                  <span className={styles.skelLine} style={{ width: "55%" }} />
                  <span className={styles.skelLine} style={{ width: "30%" }} />
                </div>
                <span className={styles.skelLine} style={{ width: 70, height: 22 }} />
              </li>
            ))}
            <li className={styles.srOnly}>Loading live prices…</li>
          </ul>
        ) : list.length === 0 ? (
          <div className={`card empty ${styles.emptyBox}`}>
            <div style={{ fontSize: "1.6rem" }} aria-hidden="true">🔍</div>
            <p style={{ margin: "6px 0 12px" }}>
              No stocks match{query.trim() ? <> &ldquo;{query.trim()}&rdquo;</> : null}
              {sector !== "All" ? <> in {sector}</> : null}.
            </p>
            <button type="button" className="btn btn-sm" onClick={clearFilters}>Clear search and filters</button>
          </div>
        ) : (
          <ul className={styles.list}>
            {list.map((s) => {
              const q = quotes[s.symbol];
              const held = state.holdings[s.symbol];
              const tone = q ? toneOf(q.change) : "flat";
              const label = q
                ? `${s.name}, ${s.symbol}, ${rupees(q.price)}, ${q.change > 0 ? "up" : q.change < 0 ? "down" : "unchanged"} ${pct(q.changePct)} today${held ? `, you own ${count(held.qty)}` : ""}. Open details`
                : `${s.name}, ${s.symbol}, no price right now${held ? `, you own ${count(held.qty)}` : ""}. Open details`;
              return (
                <li key={s.symbol}>
                  <button
                    type="button"
                    className={styles.row}
                    onClick={() => selectStock(s.symbol)}
                    aria-label={label}
                  >
                    <span className={styles.info}>
                      <span className={styles.nameLine}>
                        <span className={styles.name}>{s.name}</span>
                      </span>
                      <span className={styles.metaLine}>
                        <span className={styles.symbol}>{s.symbol}</span>
                        <span className={`pill ${styles.sectorPill}`}>{s.sector}</span>
                        {held && <span className={`pill pill-gold ${styles.sectorPill}`}>Owned · {count(held.qty)}</span>}
                      </span>
                      <span className={styles.blurb}>{s.blurb}</span>
                    </span>
                    <span className={styles.spark}>
                      <Sparkline values={q?.spark ?? []} width={84} height={30} tone={tone} />
                    </span>
                    <span className={styles.priceCol}>
                      <TickNumber className={`num ${styles.price}`} value={q?.price} text={q ? rupees(q.price) : "—"} />
                      {q ? (
                        <span className={`${styles.change} ${tone === "up" ? "chip-up" : tone === "down" ? "chip-down" : styles.changeFlat}`}>
                          <span aria-hidden="true">{arrow(q.change)} </span>
                          <span className={styles.changeAmt}>{signedRupees(q.change)} </span>
                          <span>({pct(q.changePct)})</span>
                        </span>
                      ) : (
                        <span className="tiny muted">No price yet</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
