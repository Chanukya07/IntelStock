# IntelStock Play

A paper-trading game for students and beginners learning the Indian stock market.
You get virtual money and trade real NSE stocks at live prices. No real money is involved.

Live: https://intelstock.vercel.app

## What it does

- Paper trading on 34 NSE stocks plus the NIFTY 50 index, with market, limit and stop orders
- Live prices from Yahoo Finance (free, may be delayed), refreshed every few seconds in market hours
- A guided first trade, XP, levels, daily missions, badges and a streak
- 9 short lessons with quizzes, from "what is a share" to measuring risk
- A rule-based coach, plus an optional AI chat (needs `OPENROUTER_API_KEY`)
- A portfolio risk check:
  - 1-day Value at Risk at 95%, historical and parametric
  - Annualised volatility and maximum drawdown
  - Beta against the NIFTY 50
  - Concentration warning (largest holding, effective number of stocks)
  - Stress test for a 5%, 10% or 20% market fall
  - A 0 to 100 risk score with plain-language explanations

Game progress is saved in the browser (localStorage). There are no accounts.

## Run it

```bash
cd web
npm install
npm run dev     # http://localhost:3000
npm test        # unit tests (node:test)
npx tsc --noEmit
```

## Configuration (all optional)

| Variable | What it does |
| --- | --- |
| `OPENROUTER_API_KEY` | Turns on the AI coach chat. Without it the chat says it is not set up. |
| `COACH_MODELS` | Comma-separated free OpenRouter models to try, up to 3. Only `:free` models are accepted. |
| `MARKET_PROVIDER` | Which price source to use. Defaults to `yahoo`. A broker provider can be added in `lib/market/` and selected here. |

## Layout

- `app/` pages and API routes (`/api/quotes`, `/api/history`, `/api/returns`, `/api/coach`)
- `components/` UI for each tab
- `lib/game.ts` the game engine (orders, fills, charges, XP, badges)
- `lib/risk.ts` the risk maths
- `lib/market/` the pluggable price providers and cache
- `tests/` unit tests

This is an educational tool, not investment advice.
