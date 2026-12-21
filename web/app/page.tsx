"use client";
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
            <span className="progress" aria-label="Progress to next level"><span style={{ width: `${Math.round(lvl.progress * 100)}%` }} /></span>
          </span>
        </div>
      </div>
    </header>
  );
}

function Body() {
  const { tab, ready } = useGame();
  if (!ready) return <div className="container"><div className="empty">Loading your game…</div></div>;
  return (
    <main className="container">
      {tab === "home" && <HomeTab />}
      {tab === "market" && <MarketTab />}
      {tab === "portfolio" && <PortfolioTab />}
      {tab === "learn" && <LearnTab />}
      {tab === "coach" && <CoachTab />}
      {tab === "badges" && <BadgesTab />}
      <p className="disclaimer">
        IntelStock is a learning game. All money is virtual and no real trades are placed.
        Prices come from Yahoo Finance and may be delayed. Nothing here is investment advice.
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
