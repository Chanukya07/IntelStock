// Portfolio risk maths for the risk report. Pure functions: no React, no fetch.
//
// Conventions
// - Returns are simple daily returns, as fractions (0.01 = 1%).
// - VaR is a 1-day loss expressed as a positive fraction of the invested value.
// - Portfolio history is a historical simulation with TODAY's weights:
//     r_p,t = sum_i w_i * r_i,t   over the dates every held stock and NIFTY 50 traded.
//   This answers "how would the portfolio I hold now have moved over the last year?".
import type { Series } from "./types";

export type { Series } from "./types";

export const TRADING_DAYS = 252;
/** One-sided 95% quantile of the standard normal distribution. */
export const Z95 = 1.6448536269514722;

const STRESS_DROPS = [0.05, 0.1, 0.2];
const MIN_DAYS = 60;
const MIN_BETA_PAIRS = 20;

const isGood = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

// ---------------------------------------------------------------- statistics

/** r_t = c_t / c_{t-1} - 1. Closes that are not finite or are <= 0 are dropped first. */
export function simpleReturns(closes: number[]): number[] {
  const good = closes.filter((c) => isGood(c) && c > 0);
  const out: number[] = [];
  for (let i = 1; i < good.length; i++) out.push(good[i] / good[i - 1] - 1);
  return out;
}

/** Arithmetic mean; 0 for an empty list. */
export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Sample standard deviation (divides by n-1); 0 when n < 2. */
export function stdev(xs: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const m = mean(xs);
  let ss = 0;
  for (const x of xs) ss += (x - m) * (x - m);
  return Math.sqrt(ss / (n - 1));
}

/**
 * Quantile with linear interpolation (Hyndman-Fan type 7, numpy's default):
 * h = (n-1)p, q = x[floor h] + (h - floor h) * (x[floor h + 1] - x[floor h]) on sorted x.
 * p is clamped to [0, 1]. Returns 0 for an empty list.
 */
export function quantile(xs: number[], p: number): number {
  const n = xs.length;
  if (n === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const h = (n - 1) * clamp01(p);
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, n - 1);
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}

/** Daily sample stdev scaled by sqrt(252) (square-root-of-time rule). Fraction per year. */
export function annualizedVolatility(returns: number[]): number {
  return stdev(returns) * Math.sqrt(TRADING_DAYS);
}

/**
 * Inverse standard normal CDF, Peter Acklam's rational approximation
 * (relative error below 1.15e-9 over (0, 1)).
 */
export function inverseNormal(p: number): number {
  if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pLow) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * Historical 1-day VaR: the loss not exceeded on `confidence` of past days.
 * VaR = max(0, -quantile(returns, 1 - confidence)). Fraction of value. 0 with no data.
 */
export function historicalVaR(returns: number[], confidence = 0.95): number {
  if (returns.length === 0) return 0;
  return Math.max(0, -quantile(returns, 1 - confidence));
}

/**
 * Parametric (variance-covariance, normal) 1-day VaR:
 * VaR = max(0, -(mean - z * stdev)), z = Z95 at 95%, otherwise Acklam's inverse normal.
 */
export function parametricVaR(returns: number[], confidence = 0.95): number {
  if (returns.length === 0) return 0;
  const z = confidence === 0.95 ? Z95 : inverseNormal(confidence);
  return Math.max(0, -(mean(returns) - z * stdev(returns)));
}

/**
 * Largest peak-to-trough fall of a value path, as a fraction of the peak (>= 0).
 * peakIndex/troughIndex point at that worst fall (both 0 if the path never falls).
 */
export function maxDrawdown(values: number[]): { depth: number; peakIndex: number; troughIndex: number } {
  let best = { depth: 0, peakIndex: 0, troughIndex: 0 };
  let peak = -Infinity;
  let peakIndex = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!isGood(v)) continue;
    if (v > peak) {
      peak = v;
      peakIndex = i;
      continue;
    }
    if (peak > 0) {
      const dd = (peak - v) / peak;
      if (dd > best.depth) best = { depth: dd, peakIndex, troughIndex: i };
    }
  }
  return best;
}

/**
 * Beta = sample cov(asset, market) / sample var(market), over paired days.
 * Pairs where either side is not finite are skipped. null with < 20 pairs or a flat market
 * (daily market stdev below 1e-7, which also absorbs floating-point noise).
 */
export function beta(asset: number[], market: number[]): number | null {
  const a: number[] = [];
  const m: number[] = [];
  const n0 = Math.min(asset.length, market.length);
  for (let i = 0; i < n0; i++) {
    if (isGood(asset[i]) && isGood(market[i])) {
      a.push(asset[i]);
      m.push(market[i]);
    }
  }
  const n = a.length;
  if (n < MIN_BETA_PAIRS) return null;
  const ma = mean(a);
  const mm = mean(m);
  let cov = 0;
  let vm = 0;
  for (let i = 0; i < n; i++) {
    cov += (a[i] - ma) * (m[i] - mm);
    vm += (m[i] - mm) * (m[i] - mm);
  }
  if (vm / (n - 1) < 1e-14) return null;
  return cov / vm; // the (n-1) factors cancel
}

// ---------------------------------------------------------------- data shaping

function toMap(s: Series): Map<string, number> {
  const m = new Map<string, number>();
  const n = Math.min(s.dates.length, s.closes.length);
  for (let i = 0; i < n; i++) {
    const c = s.closes[i];
    if (isGood(c) && c > 0) m.set(s.dates[i], c); // later duplicates win
  }
  return m;
}

/** Inner join on dates: keeps only dates present (with a valid close) in every series and the index. */
export function alignSeries(
  series: Record<string, Series>,
  index: Series,
): { dates: string[]; closes: Record<string, number[]>; index: number[] } {
  const idx = toMap(index);
  const maps = Object.entries(series).map(([sym, s]) => [sym, toMap(s)] as const);
  const dates = [...idx.keys()].filter((d) => maps.every(([, m]) => m.has(d))).sort();
  const closes: Record<string, number[]> = {};
  for (const [sym, m] of maps) closes[sym] = dates.map((d) => m.get(d) as number);
  return { dates, closes, index: dates.map((d) => idx.get(d) as number) };
}

// ---------------------------------------------------------------- portfolio

export interface Position { symbol: string; sector: string; value: number } // value = qty * live price, rupees

export interface Concentration {
  weights: { symbol: string; weight: number }[];
  hhi: number;
  effectiveN: number;
  top: { symbol: string; weight: number } | null;
  sectors: { sector: string; weight: number }[];
  topSector: { sector: string; weight: number } | null;
}

/** Positions with a non-positive or non-finite value are ignored; repeated symbols are added up. */
function cleanPositions(positions: Position[]): Position[] {
  const by = new Map<string, Position>();
  for (const p of positions) {
    if (!isGood(p.value) || p.value <= 0) continue;
    const prev = by.get(p.symbol);
    by.set(p.symbol, prev ? { ...prev, value: prev.value + p.value } : { ...p });
  }
  return [...by.values()];
}

/**
 * Weights by value, Herfindahl-Hirschman index (sum of squared weights) and
 * effective number of stocks 1/HHI (n for n equal weights).
 */
export function concentration(positions: Position[]): Concentration {
  const ps = cleanPositions(positions);
  const total = ps.reduce((s, p) => s + p.value, 0);
  if (ps.length === 0 || total <= 0) {
    return { weights: [], hhi: 0, effectiveN: 0, top: null, sectors: [], topSector: null };
  }
  const weights = ps
    .map((p) => ({ symbol: p.symbol, weight: p.value / total }))
    .sort((a, b) => b.weight - a.weight || a.symbol.localeCompare(b.symbol));
  const hhi = weights.reduce((s, w) => s + w.weight * w.weight, 0);
  const sec = new Map<string, number>();
  for (const p of ps) sec.set(p.sector, (sec.get(p.sector) ?? 0) + p.value / total);
  const sectors = [...sec.entries()]
    .map(([sector, weight]) => ({ sector, weight }))
    .sort((a, b) => b.weight - a.weight || a.sector.localeCompare(b.sector));
  return { weights, hhi, effectiveN: hhi > 0 ? 1 / hhi : 0, top: weights[0], sectors, topSector: sectors[0] };
}

export interface StressResult { drop: number; loss: number; pctOfInvested: number; pctOfTotal: number }

/**
 * Beta-scaled stress test: if NIFTY 50 falls by `marketDrop` (0.10 = 10%), each stock moves by
 * beta_i * marketDrop. loss = sum(value_i * beta_i * marketDrop), a missing/null beta counts as 1.
 * Negative betas offset losses honestly; only the total is clamped at 0.
 */
export function stressTest(
  positions: Position[],
  betas: Record<string, number | null>,
  marketDrop: number,
  cash: number,
): StressResult {
  const ps = cleanPositions(positions);
  const invested = ps.reduce((s, p) => s + p.value, 0);
  const total = invested + Math.max(0, isGood(cash) ? cash : 0);
  let loss = 0;
  for (const p of ps) {
    const b = betas[p.symbol];
    loss += p.value * (isGood(b) ? b : 1) * marketDrop;
  }
  loss = Math.max(0, loss);
  return {
    drop: marketDrop,
    loss,
    pctOfInvested: invested > 0 ? loss / invested : 0,
    pctOfTotal: total > 0 ? loss / total : 0,
  };
}

export type RiskLevel = "Low" | "Moderate" | "High" | "Very high";

export interface RiskReport {
  investedValue: number; cash: number; totalValue: number; investedShare: number;
  days: number;
  insufficientData: boolean;
  var95: { historical: number; parametric: number; historicalRupees: number; parametricRupees: number };
  volatility: number;
  maxDrawdown: number;
  beta: number | null;
  betas: Record<string, number | null>;
  concentration: Concentration;
  stress: StressResult[];
  score: number;
  level: RiskLevel;
  explanations: string[];
  warnings: string[];
}

/**
 * Risk score, 0-100 (higher = riskier). Each part is clamped to [0, 1] and rises with risk,
 * so the score is monotone (never falls) in volatility, top weight, beta and drawdown:
 *   raw = 40 * clamp(vol / 0.45)                 annual volatility, 45%+ maxes out
 *       + 30 * clamp((topWeight - 0.2) / 0.6)    biggest stock: 20% scores 0, 80%+ maxes out
 *       + 15 * clamp((beta - 0.8) / 0.8)         beta 0.8 scores 0, 1.6+ maxes out; unknown beta = 7.5
 *       + 15 * clamp(mdd / 0.4)                  worst fall: 40%+ maxes out
 *   score = round(raw * investedShare)           cash is riskless, so it scales account risk down
 */
export function riskScore(input: { volatility: number; topWeight: number; beta: number | null; maxDrawdown: number; investedShare: number }): number {
  const betaPart = input.beta == null ? 7.5 : 15 * clamp01((input.beta - 0.8) / 0.8);
  const raw =
    40 * clamp01(input.volatility / 0.45) +
    30 * clamp01((input.topWeight - 0.2) / 0.6) +
    betaPart +
    15 * clamp01(input.maxDrawdown / 0.4);
  return Math.max(0, Math.min(100, Math.round(raw * clamp01(input.investedShare))));
}

export function riskLevel(score: number): RiskLevel {
  if (score < 25) return "Low";
  if (score < 50) return "Moderate";
  if (score < 75) return "High";
  return "Very high";
}

const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const pct = (f: number) => `${(f * 100).toFixed(1)}%`;

export function buildRiskReport(input: {
  positions: Position[];
  cash: number;
  series: Record<string, Series>;
  index: Series;
}): RiskReport {
  const ps = cleanPositions(input.positions);
  const cash = Math.max(0, isGood(input.cash) ? input.cash : 0);
  const investedValue = ps.reduce((s, p) => s + p.value, 0);
  const totalValue = investedValue + cash;
  const investedShare = totalValue > 0 ? investedValue / totalValue : 0;
  const conc = concentration(ps);
  const warnings: string[] = [];
  const explanations: string[] = [];

  // Held stocks with usable daily history. Stocks without it are stood in for by NIFTY 50
  // (beta 1), the same assumption the stress test makes for an unknown beta.
  const withData: Record<string, Series> = {};
  const noData: string[] = [];
  for (const p of ps) {
    const s = input.series[p.symbol];
    if (s && simpleReturns(s.closes).length > 0) withData[p.symbol] = s;
    else noData.push(p.symbol);
  }

  const aligned = alignSeries(withData, input.index);
  const mkt = simpleReturns(aligned.index);
  const days = ps.length > 0 && aligned.dates.length >= 2 ? mkt.length : 0;

  const betas: Record<string, number | null> = {};
  const stockReturns: Record<string, number[]> = {};
  for (const p of ps) {
    if (withData[p.symbol] && days > 0) {
      stockReturns[p.symbol] = simpleReturns(aligned.closes[p.symbol]);
      betas[p.symbol] = beta(stockReturns[p.symbol], mkt);
    } else {
      stockReturns[p.symbol] = mkt; // NIFTY 50 stand-in
      betas[p.symbol] = null;
    }
  }

  const port: number[] = [];
  if (days > 0) {
    for (let t = 0; t < days; t++) {
      let r = 0;
      for (const p of ps) r += (p.value / investedValue) * stockReturns[p.symbol][t];
      port.push(r);
    }
  }

  const histVaR = historicalVaR(port);
  const paraVaR = parametricVaR(port);
  const volatility = annualizedVolatility(port);
  const path = [1];
  for (const r of port) path.push(path[path.length - 1] * (1 + r));
  const mdd = maxDrawdown(path).depth;
  const portBeta = beta(port, mkt);
  const stress = STRESS_DROPS.map((d) => stressTest(ps, betas, d, cash));
  const insufficientData = days < MIN_DAYS;

  const score =
    ps.length === 0
      ? 0
      : riskScore({ volatility, topWeight: conc.top?.weight ?? 0, beta: portBeta, maxDrawdown: mdd, investedShare });

  if (ps.length === 0) {
    explanations.push("You hold only cash right now, so market moves can't change your account value.");
  } else {
    if (days >= 2) {
      explanations.push(
        `On about 19 out of 20 trading days, you'd lose less than ${rupees(histVaR * investedValue)} in a day (based on the last ${days} trading days). ` +
          `The normal-curve estimate is ${rupees(paraVaR * investedValue)}. This is not the worst case: on about 1 day in 20 the loss is bigger.`,
      );
      explanations.push(
        `Volatility is ${pct(volatility)} a year: in a typical year your holdings could swing about ${rupees(volatility * investedValue)} up or down.`,
      );
      explanations.push(
        mdd > 0
          ? `If you had held these same stocks, the worst fall from a high point was ${pct(mdd)}, about ${rupees(mdd * investedValue)} on today's holdings.`
          : "If you had held these same stocks, they never fell below an earlier high in this period.",
      );
    }
    if (portBeta != null) {
      explanations.push(
        `Your beta vs NIFTY 50 is ${portBeta.toFixed(2)}: when the market moves 1%, your holdings have moved about ${Math.abs(portBeta).toFixed(2)}%` +
          (portBeta < 0 ? " in the opposite direction." : portBeta > 1 ? ", more than the market." : portBeta < 1 ? ", less than the market." : ", in step with the market."),
      );
    }
    if (conc.top) {
      explanations.push(
        `Your biggest holding, ${conc.top.symbol}, is ${pct(conc.top.weight)} of your stocks (${rupees(conc.top.weight * investedValue)}). ` +
          `Your money is spread like ${conc.effectiveN.toFixed(1)} equal-sized stocks.`,
      );
    }
    const s10 = stress[1];
    explanations.push(
      `If NIFTY 50 fell 10%, you could lose about ${rupees(s10.loss)}, which is ${pct(s10.pctOfTotal)} of your whole account including cash.`,
    );
    if (cash > 0) {
      explanations.push(`${pct(1 - investedShare)} of your account (${rupees(cash)}) is cash, which doesn't fall when the market does.`);
    }

    if (conc.top && conc.top.weight > 0.4) {
      warnings.push(`${conc.top.symbol} is ${pct(conc.top.weight)} of your stocks. More than 40% in one stock means one bad day for it hurts a lot.`);
    }
    if (conc.topSector && conc.topSector.weight > 0.6) {
      warnings.push(`${pct(conc.topSector.weight)} of your stocks are in ${conc.topSector.sector}. Stocks in one sector often fall together.`);
    }
    if (ps.length < 3) {
      warnings.push(`You hold only ${ps.length} stock${ps.length === 1 ? "" : "s"}. Holding 3 or more in different sectors spreads your risk.`);
    }
    if (insufficientData) {
      warnings.push(`Only ${days} days of shared price history, so these numbers are rough. We like at least ${MIN_DAYS}.`);
    }
    if (noData.length > 0) {
      warnings.push(`No price history for ${noData.join(", ")} right now, so we assumed ${noData.length === 1 ? "it moves" : "they move"} like NIFTY 50.`);
    }
  }

  return {
    investedValue,
    cash,
    totalValue,
    investedShare,
    days,
    insufficientData,
    var95: {
      historical: histVaR,
      parametric: paraVaR,
      historicalRupees: histVaR * investedValue,
      parametricRupees: paraVaR * investedValue,
    },
    volatility,
    maxDrawdown: mdd,
    beta: portBeta,
    betas,
    concentration: conc,
    stress,
    score,
    level: riskLevel(score),
    explanations,
    warnings,
  };
}
