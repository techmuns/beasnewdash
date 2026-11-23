# Volume & Delivery Dashboard

A clean, colourful dashboard that tracks **trading volume** and **delivery** (how much
traded stock is actually bought-to-keep vs day-trade churn) for 5 Indian companies —
built to be understandable at a glance, even by people who know nothing about stocks.

| Company | NSE | Yahoo | Sector |
|---|---|---|---|
| ICICI Bank | `ICICIBANK` | `ICICIBANK.NS` | Banking |
| Entero Health | `ENTERO` | `ENTERO.NS` | Healthcare Distribution |
| SBFC Finance | `SBFC` | `SBFC.NS` | NBFC / Finance |
| E2E Networks | `E2E` | `E2E.NS` | Technology / Cloud |
| HDFC Life | `HDFCLIFE` | `HDFCLIFE.NS` | Insurance |

**Phase 1** shipped the skeleton, the UI design system, the core price/volume/delivery
pipeline and a fully-working **Volume & Delivery** tab. **Phase 2** adds the deals,
results/events and broker layer — the **Event Reactions** and **Bulk Deals** tabs are now
live. **Big Moves** and **Volatility** remain styled "coming soon" placeholders for Phase 3
(Telegram PDF feeds + the AI "why did it move" explainer).

## Stack

- **Frontend** — Vite + React + TypeScript + Tailwind CSS, with a hand-rolled SVG chart
  kit (no chart library). Built to `dist/`.
- **Serving** — a thin Cloudflare Worker (`worker/index.js`) serves the built SPA as
  static assets plus one live route (`GET /api/health`). Config in `wrangler.jsonc`.
- **Data** — plain committed JSON in `public/data/*.json`, produced by dependency-free
  Node 22 ESM scripts in `scripts/` and refreshed daily by a GitHub Action. First paint
  reads the committed JSON, so the dashboard never depends on the Worker being up.

## Data pipeline

| Script | Output | Source |
|---|---|---|
| `scripts/build-history.mjs` | `public/data/history.json` | Yahoo (close, volume) + NSE `sec_bhavdata_full` (delivery) |
| `scripts/build-fundamentals.mjs` | `public/data/fundamentals.json` | screener.in (ROE for financials, net margin for others) |
| `scripts/build-deals.mjs` | `public/data/deals.json` | NSE bulk/block deals + 5-day after-move from history |
| `scripts/build-results.mjs` | `public/data/results.json` | screener quarterly figures + NSE result dates + reaction |
| `scripts/build-events.mjs` | `public/data/events.json` | curated RBI MPC / US FOMC / Budget calendar |
| `scripts/build-vix.mjs` | `public/data/vix.json` | Yahoo `^INDIAVIX` (for the Phase-3 volatility view) |
| `scripts/build-brokers.mjs` | `public/data/brokers.json` | public `@researchreportss` Telegram (text, no login) |
| `scripts/build-metadata.mjs` | `public/data/metadata.json` | derived freshness manifest |

All public sources, no secrets. Each builder is best-effort and merge-guarded. Figures
are honest: a growth % across a loss is shown as the raw figure + a Strong/Mixed/Weak tag,
never a misleading rate; a field a source doesn't state stays `null`.

`build-history.mjs` auto-detects a thin delivery history and runs a one-time **~500
trading-day NSE bhavcopy backfill**; after that, daily runs just append recent days.
Every ticker/day is best-effort — one failure never breaks the run, and merge guards
never overwrite good data with empty.

```bash
npm run data           # history + fundamentals + metadata
npm run history -- --backfill=500   # force a full delivery backfill
```

### `history.json` shape

```jsonc
{
  "generatedAt": "2026-11-23T…Z",
  "source": "Yahoo Finance (close, volume) + NSE sec_bhavdata_full (delivery)",
  "tickers": {
    "ICICIBANK": {
      "name": "ICICI Bank",
      "sector": "Banking",
      "dates":       ["2024-10-24", "…", "2026-11-23"],
      "close":       [1260.5, "…", 1607.9],
      "volume":      [9123456, "…", 8654535],
      "deliveryPct": [64.2, "…", null],   // null = not yet settled / outside backfill
      "deliveryQty": [5860012, "…", null]
    }
    // … 4 more companies
  }
}
```

## Develop & build

```bash
npm install
npm run dev      # local dev server
npm run build    # tsc + vite build -> dist/
npm run preview  # serve the production build
```

## Deploy (Cloudflare)

The repo is build-ready. Connect GitHub → Cloudflare Pages/Workers once; the build
command is `npm run build` and the Worker serves `./dist` via the `ASSETS` binding in
`wrangler.jsonc`. The daily GitHub Action (`.github/workflows/daily-refresh.yml`) commits
refreshed data back to `main` after the Indian market closes, which redeploys automatically.

> Figures are end-of-day and for information only — not investment advice.
