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

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "🏠" },
  { id: "market", label: "Market", icon: "📈" },
  { id: "portfolio", label: "Portfolio", icon: "💼" },
  { id: "learn", label: "Learn", icon: "📚" },
  { id: "coach", label: "Coach", icon: "🤖" },
  { id: "badges", label: "Badges", icon: "🏅" },
];

function Nav({ className }: { className: string }) {
  const { tab, setTab } = useGame();
  return (
    <nav className={`nav ${className}`} aria-label="Main">
      {TABS.map((t) => (
        <button key={t.id} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
          <span className="nav-icon" aria-hidden>{t.icon}</span>{t.label}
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
        <div className="logo"><span className="logo-mark" aria-hidden>📊</span>IntelStock</div>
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
      {tab === "home" && <HomeTab />}
      {tab === "market" && <MarketTab />}
      {tab === "portfolio" && <PortfolioTab />}
      {tab === "learn" && <LearnTab />}
      {tab === "coach" && <CoachTab />}
      {tab === "badges" && <BadgesTab />}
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
