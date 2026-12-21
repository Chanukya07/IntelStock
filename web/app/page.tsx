"use client";
import { useEffect, useRef } from "react";
import { GameProvider, useGame, type Tab } from "@/components/GameProvider";
import { levelFor } from "@/lib/game";
import { istTime } from "@/lib/format";
import HomeTab from "@/components/HomeTab";
import MarketTab from "@/components/MarketTab";
import PortfolioTab from "@/components/PortfolioTab";
import LearnTab from "@/components/LearnTab";
import CoachTab from "@/components/CoachTab";
import BadgesTab from "@/components/BadgesTab";
import StockPanel from "@/components/StockPanel";
import Toasts from "@/components/Toasts";

// One h1 per tab (visually hidden). Focus moves to it when the tab changes.
const TAB_TITLE: Record<Tab, string> = {
  home: "IntelStock home",
  market: "Market",
  portfolio: "Your portfolio",
  learn: "Learn",
  coach: "Coach",
  badges: "Badges and levels",
};

// Thin line icons, drawn on a 24px grid in the current text colour.
const ICONS: Record<Tab, React.ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  market: <path d="M4 17.5 9 12l3.5 3.5L20 8m0 0h-4.5M20 8v4.5" />,
  portfolio: <><rect x="4" y="7.5" width="16" height="11.5" rx="2.5" /><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M4 12.5h16" /></>,
  learn: <path d="M12 7c-2-1.6-4.6-2-8-1.5v12.5c3.4-.5 6 0 8 1.5m0-12.5c2-1.6 4.6-2 8-1.5v12.5c-3.4-.5-6 0-8 1.5m0-12.5v12.5" />,
  coach: <path d="M5 18.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8.5zM9 10h6M9 13h3.5" />,
  badges: <><circle cx="12" cy="9.5" r="5" /><path d="m9 13.8-1.5 6.2 4.5-2.2 4.5 2.2-1.5-6.2" /></>,
};

const TABS: { id: Tab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "market", label: "Market" },
  { id: "portfolio", label: "Portfolio" },
  { id: "learn", label: "Learn" },
  { id: "coach", label: "Coach" },
  { id: "badges", label: "Badges" },
];

function Icon({ tab }: { tab: Tab }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {ICONS[tab]}
    </svg>
  );
}

function Nav({ className }: { className: string }) {
  const { tab, setTab } = useGame();
  return (
    <nav className={`nav ${className}`} aria-label="Main">
      {TABS.map((t) => (
        <button key={t.id} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
          <span className="nav-icon" aria-hidden><Icon tab={t.id} /></span>{t.label}
        </button>
      ))}
    </nav>
  );
}

function Header() {
  const { state, market, pricesAt } = useGame();
  const lvl = levelFor(state.xp);
  return (
    <header className="header">
      <div className="header-inner">
        <div className="logo"><span className="logo-mark" aria-hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false">
              <path d="M5 19V13M10 19V9M15 19v-4M20 19V5" />
            </svg>
          </span>IntelStock</div>
        <Nav className="nav-desktop" />
        <div className="row" style={{ gap: 14 }}>
          <span className="small muted row" style={{ gap: 6 }} title={market?.detail ?? ""}>
            <span className={`market-dot ${market?.open ? "open" : ""}`} aria-hidden />
            {market ? market.label : "Loading prices"}
            {pricesAt ? <span className="tiny">· {istTime(pricesAt)}</span> : null}
          </span>
          <span className="level-chip" title={`${state.xp} XP`}>
            <span className="pill pill-accent">Lv {lvl.level}</span>
            <span
              className="progress"
              role="progressbar"
              aria-label="Progress to next level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(lvl.progress * 100)}
            ><span style={{ width: `${Math.round(lvl.progress * 100)}%` }} /></span>
          </span>
        </div>
      </div>
    </header>
  );
}

function Body() {
  const { tab, ready } = useGame();
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const lastTab = useRef<Tab | null>(null);
  useEffect(() => {
    if (!ready) return;
    // Don't steal focus on first load; only when the player changes tab.
    if (lastTab.current !== null && lastTab.current !== tab) h1Ref.current?.focus();
    lastTab.current = tab;
  }, [tab, ready]);
  if (!ready) return <div className="container"><div className="empty">Loading your game…</div></div>;
  return (
    <main className="container">
      <h1 ref={h1Ref} tabIndex={-1} className="sr-only">{TAB_TITLE[tab]}</h1>
      <div key={tab} className="tab-enter">
      {tab === "home" && <HomeTab />}
      {tab === "market" && <MarketTab />}
      {tab === "portfolio" && <PortfolioTab />}
      {tab === "learn" && <LearnTab />}
      {tab === "coach" && <CoachTab />}
      {tab === "badges" && <BadgesTab />}
      </div>
      <p className="disclaimer">
        IntelStock is a learning game, not a SEBI-registered investment adviser or research analyst.
        All money is virtual and no real trades are placed. Companies shown are for learning, not
        recommendations. Prices come from Yahoo Finance and may be delayed. Investments in the
        securities market are subject to market risks; past returns do not guarantee future returns.
      </p>
    </main>
  );
}

export default function Page() {
  return (
    <GameProvider>
      <Header />
      <Body />
      <StockPanel />
      <Nav className="bottom-nav" />
      <Toasts />
    </GameProvider>
  );
}
