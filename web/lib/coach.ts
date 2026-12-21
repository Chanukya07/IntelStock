// The coach's built-in brain: short, educational tips and health checks.
// Pure functions, no React, so they are easy to test.
import { availableCash, portfolioSummary, type Fill, type GameState } from "./game";
import { STOCK_BY_SYMBOL } from "./stocks";
import { pct, rupees } from "./format";
import type { Quote } from "./types";

export interface CoachTipItem { title: string; body: string }
export interface ReviewItem { tone: "good" | "warn" | "info"; title: string; body: string }

const sectorOf = (sym: string) => STOCK_BY_SYMBOL[sym]?.sector ?? "Other";
const priceOf = (sym: string, s: GameState, quotes: Record<string, Quote>) =>
  quotes[sym]?.price ?? s.holdings[sym]?.avg ?? 0;

function hasStopFor(s: GameState, sym: string): boolean {
  return s.pending.some((o) => o.symbol === sym && o.side === "sell" && o.kind === "stop");
}

/** 1 to 3 tips to show right after a trade. `state` already includes the fill. */
export function tipsForFill(state: GameState, fill: Fill, quotes: Record<string, Quote>): CoachTipItem[] {
  const tips: CoachTipItem[] = [];
  const sym = fill.symbol;
  const q = quotes[sym];
  const value = fill.qty * fill.price;
  const total = portfolioSummary(state, quotes).total;
  const h = state.holdings[sym];

  if (fill.side === "sell" && fill.realized != null) {
    if (fill.realized > 0) {
      tips.push({
        title: "Profit booked",
        body: `You booked ${rupees(fill.realized)} after charges. This profit is "realized" now: it's locked in as cash, whatever ${sym} does next.`,
      });
    } else if (fill.realized < 0) {
      tips.push({
        title: "Loss locked in",
        body: `Selling below your buy price made the loss of ${rupees(Math.abs(fill.realized))} real. That's sometimes the right call. A stop-loss order sets your exit point in advance, which helps keep one loss small. In a fast fall it can sell below your trigger.`,
      });
    }
  }

  if (fill.side === "buy") {
    if (q && q.changePct > 3) {
      tips.push({
        title: "Chasing a jump?",
        body: `${sym} was already up ${pct(q.changePct)} today when you bought. A big one-day jump doesn't tell you what happens next. Buying after a rally is called "chasing". Ask yourself why you'd buy it on a quiet day too.`,
      });
    }
    // First stock in a sector: this is the only holding in that sector, and it's a fresh position.
    const sector = sectorOf(sym);
    const othersInSector = Object.keys(state.holdings).filter((s) => s !== sym && sectorOf(s) === sector);
    if (h && h.qty === fill.qty && othersInSector.length === 0) {
      const n = new Set(Object.keys(state.holdings).map(sectorOf)).size;
      if (n > 1) {
        tips.push({
          title: "Nice spread",
          body: `${sector} is a new sector for you. You now own stocks in ${n} sectors. Spreading money across different kinds of business is called diversification. It means one bad sector hurts less.`,
        });
      }
    }
    if (q && q.changePct < -2 && !hasStopFor(state, sym)) {
      tips.push({
        title: "Think about a stop-loss",
        body: `${sym} is down ${Math.abs(q.changePct).toFixed(2)}% today. If it keeps falling, a stop-loss order sells for you once the price falls to a trigger you choose. That helps limit the loss, though in a fast fall it can sell below your trigger.`,
      });
    }
  }

  if (h && total > 0) {
    const weight = (h.qty * priceOf(sym, state, quotes)) / total;
    if (weight > 0.2) {
      tips.push({
        title: "Big bet on one stock",
        body: `${sym} is now about ${Math.round(weight * 100)}% of your portfolio. If it drops 10%, your whole portfolio drops about ${Math.round(weight * 10)}%. Many investors avoid putting more than 20–25% of their money in one stock.`,
      });
    }
  }

  if (value < 2000) {
    tips.push({
      title: "Small trades and charges",
      body: `This trade was only ${rupees(value, 0)}. In real life, some charges are a fixed amount per order, not a percentage, so they take a bigger slice of a small trade. Fewer, well-thought-out trades usually cost less.`,
    });
  }

  if (tips.length === 0) {
    tips.push(fill.side === "buy"
      ? { title: "Trade done", body: `You bought ${fill.qty} ${sym} at ${rupees(fill.price)}. Check the Portfolio tab to watch your profit or loss move with the price.` }
      : { title: "Trade done", body: `You sold ${fill.qty} ${sym} at ${rupees(fill.price)}. The cash is back in your account, ready for your next idea.` });
  }
  return tips.slice(0, 3);
}

/** Health checks for the whole portfolio, for the Coach tab. */
export function portfolioReview(state: GameState, quotes: Record<string, Quote>, index: Quote | null): ReviewItem[] {
  const out: ReviewItem[] = [];
  if (state.fills.length === 0) {
    out.push({
      tone: "info",
      title: "Make your first trade",
      body: "You haven't traded yet. Start the guided first trade on the Home tab. It walks you through buying a few shares step by step.",
    });
    return out;
  }

  const sum = portfolioSummary(state, quotes);
  const total = sum.total;
  const syms = Object.keys(state.holdings);
  const cash = availableCash(state, quotes);

  if (total > 0 && cash / total > 0.8) {
    out.push({
      tone: "info",
      title: "Lots of idle cash",
      body: `About ${Math.round((cash / total) * 100)}% of your money is sitting as cash. Cash is safe but doesn't grow. Try building a small mix of stocks to learn how a portfolio behaves.`,
    });
  }

  const sectorValue: Record<string, number> = {};
  let biggest: { sym: string; w: number } | null = null;
  for (const sym of syms) {
    const v = state.holdings[sym].qty * priceOf(sym, state, quotes);
    const w = total > 0 ? v / total : 0;
    if (!biggest || w > biggest.w) biggest = { sym, w };
    const sec = sectorOf(sym);
    sectorValue[sec] = (sectorValue[sec] ?? 0) + v;
  }
  if (biggest && biggest.w > 0.25) {
    out.push({
      tone: "warn",
      title: `${biggest.sym} is a big chunk`,
      body: `${biggest.sym} is about ${Math.round(biggest.w * 100)}% of your portfolio. If that one company has bad news, you feel it a lot. Many investors avoid putting more than 20–25% of their money in one stock. Spreading out lowers that risk.`,
    });
  }
  const topSector = Object.entries(sectorValue).sort((a, b) => b[1] - a[1])[0];
  if (topSector && total > 0 && topSector[1] / total > 0.5) {
    out.push({
      tone: "warn",
      title: `Heavy on ${topSector[0]}`,
      body: `Over half your portfolio is in ${topSector[0]}. Stocks in the same sector often rise and fall together, so this is closer to one big bet than many small ones.`,
    });
  }

  const sectors = Object.keys(sectorValue).length;
  if (syms.length > 0 && sectors < 3) {
    out.push({
      tone: "info",
      title: `${sectors} sector${sectors === 1 ? "" : "s"} so far`,
      body: "Try owning stocks from at least 3 different sectors, like IT, Banking and FMCG. That's diversification, and it earns a badge too.",
    });
  } else if (sectors >= 3) {
    out.push({
      tone: "good",
      title: `Spread across ${sectors} sectors`,
      body: "Good diversification. When one part of the market has a bad day, the others can soften the hit.",
    });
  }

  const unprotected = syms.filter((sym) => {
    const px = quotes[sym]?.price;
    const h = state.holdings[sym];
    return px != null && h.avg > 0 && (px - h.avg) / h.avg < -0.08 && !hasStopFor(state, sym);
  });
  if (unprotected.length) {
    out.push({
      tone: "warn",
      title: "Falling stocks with no safety net",
      body: `${unprotected.join(", ")} ${unprotected.length === 1 ? "is" : "are"} down more than 8% from your buy price, with no stop-loss order. Decide now at what price you'd exit, rather than hoping.`,
    });
  }

  const n0 = state.benchmark.niftyStart, n1 = index?.price;
  if (n0 && n1 && sum.priced) {
    const nifty = ((n1 - n0) / n0) * 100;
    const diff = sum.returnPct - nifty;
    if (Math.abs(diff) < 0.1) {
      out.push({ tone: "info", title: "Level with the Nifty 50", body: `Your return is ${pct(sum.returnPct)}, about the same as the Nifty 50's ${pct(nifty)} since you started. An index fund would have done about the same with less effort.` });
    } else if (diff > 0) {
      out.push({ tone: "good", title: "Ahead of the Nifty 50", body: `You're at ${pct(sum.returnPct)} vs the Nifty 50's ${pct(nifty)} since you started. Nice! Remember that short-term wins can include luck.` });
    } else {
      out.push({ tone: "info", title: "Behind the Nifty 50", body: `You're at ${pct(sum.returnPct)} vs the Nifty 50's ${pct(nifty)} since you started. Beating the index is hard, even for professionals. That's why many people buy index funds.` });
    }
  }

  if (!out.some((r) => r.tone === "warn")) {
    out.push({ tone: "good", title: "No red flags", body: "Your portfolio looks balanced right now. Keep learning, and check back after the next price moves." });
  }
  return out;
}

export const FAQ: { q: string; a: string }[] = [
  {
    q: "What is a stock?",
    a: "A stock (or share) is a tiny piece of ownership in a company. If a company has 100 crore shares and you own 10, you own a very small slice of it. When the company does well, people may pay more for its shares, so the price can rise. It can also fall.",
  },
  {
    q: "What is the Nifty 50?",
    a: "The Nifty 50 is an index of 50 large companies listed on the NSE (National Stock Exchange), weighted by size. Its value goes up or down with those companies' prices, with the biggest ones counting most. People use it as a quick read on how large Indian companies are doing. You can compare your return with it in this game.",
  },
  {
    q: "What is a limit order?",
    a: "A limit order says the price you're willing to pay (or accept). A buy limit at ₹1,500 only fills if the price is ₹1,500 or lower. A sell limit only fills at your price or higher. If the price never reaches it, the order just waits.",
  },
  {
    q: "What is a stop-loss?",
    a: "A stop-loss is a sell order that waits below the current price. If the price falls to your trigger, it sells at the next available price. That helps limit a loss, but it can't cap it exactly: in a fast fall, or if the price opens below your trigger, the sale can happen lower. Example: you bought at ₹1,000 and set a stop at ₹920. If the price drops to ₹920, your shares are sold at about ₹920, or lower in a fast fall.",
  },
  {
    q: "Why did my order not fill?",
    a: "Usually one of three reasons: the market is closed (NSE trades 9:15 AM to 3:30 PM IST on weekdays), your limit price hasn't been reached yet, or your stop-loss trigger hasn't been hit. Waiting orders show in the Portfolio tab, and you can cancel them there.",
  },
  {
    q: "What is P&L?",
    a: "P&L means profit and loss. Unrealized P&L is the gain or loss on shares you still hold; it changes with the price. Realized P&L is what you locked in when you sold. Only realized P&L turns into cash.",
  },
  {
    q: "Is this real money?",
    a: "No. IntelStock is a paper trading game. You get practice money (₹10 lakh, or a budget you pick on Home), and no real shares are bought or sold. Prices are real, so you learn how the market moves without risking anything.",
  },
  {
    q: 'What does "delayed price" mean?',
    a: "The prices here come from a free data source and can be a few minutes behind the live exchange. That's fine for learning. Real trading apps show live prices, and those can differ slightly from what you see here.",
  },
  {
    q: "What is diversification?",
    a: "Diversification means not putting all your eggs in one basket. Owning stocks from different sectors (like IT, Banking and FMCG) means one bad company or sector hurts your total less. It reduces risk, but it doesn't remove it.",
  },
  {
    q: "What are charges?",
    a: "Real trades have costs: brokerage, exchange fees, taxes like STT and GST, and stamp duty. This game uses a simple 0.1% charge on each trade to remind you that every trade costs a little. Many small trades add up.",
  },
];
