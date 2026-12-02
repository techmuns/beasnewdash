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

All **five tabs are live**: **Volume & Delivery** (price/volume/delivery), **Big Moves**
(every >5% day with an evidence-only AI "why did it move?" explainer), **Event Reactions**
(quarterly results → how the stock reacted + broker calls), **Bulk Deals** (who bought/sold
big blocks) and **Volatility** (a calm→nervous nervousness meter). Built over three phases;
the app builds and renders honest empty states with **zero secrets present**.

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
| `scripts/build-sectors.mjs` | `public/data/sectors.json` | sector reaction comparison (cores + ~4 liquid peers each) |
| `scripts/build-vix.mjs` | `public/data/vix.json` | Yahoo `^INDIAVIX` (India VIX) |
| `scripts/scrape-announcements.mjs` | `public/data/announcements.json` | NSE official filings (Big Moves evidence) |
| `scripts/build-big-moves.mjs` | `public/data/big-moves.json` | >=5% days + evidence + **Bedrock** evidence-only explainer |
| `scripts/collect-telegram.py` + `scripts/build-brokers.mjs` | `public/data/brokers.json` | authenticated Telegram (text + **Bedrock** PDF read) |
| `scripts/build-metadata.mjs` | `public/data/metadata.json` | derived freshness manifest |
| `scripts/build-snapshot-pdf.mjs` | `public/snapshots/<TICKER>.pdf` | colourful one-company print snapshot (Chromium → PDF) — every feed on 3 pages |

The **Sectors** view (inside Event Reactions, "By sector") answers "which sector reacts most
to earnings / RBI / Fed?" fairly: a few liquid peers per sector are fetched **server-side only**
(never added to the switcher, never shipped to the browser) and aggregated into the small
`sectors.json`. Each builder is best-effort and merge-guarded. Figures are honest: a growth % across a loss
is shown as the raw figure + a Strong/Solid/Mixed/Weak tag, never a misleading rate; a field
a source doesn't state stays `null`; and the AI explains a move **only** from supplied
evidence (reported / possible / unknown), always citing its source — never a bare claim.

### Secrets (optional — the app builds & renders honest empty states without them)

Set as GitHub Actions secrets (`BEDROCK_*` also as repo *variables* where noted):

| Name | Powers | Absent → |
|---|---|---|
| `BEDROCK_API_KEY` | the AI move-explainer & broker-PDF reader (Bedrock Converse) | moves show evidence counts, `why.status='unknown'` |
| `MUNS_TOKEN` | confirms >5% moves against the authoritative feed | moves kept as-is (history already repairs bad ticks) |
| `TELEGRAM_CREDENTIALS` | the authenticated broker feed (read-only Telethon) | broker strip shows its honest empty state |
| `BEDROCK_REGION`, `BEDROCK_MODEL_IDS` (vars) | region / model-fallback chain | `us-east-1` + a sane default chain |

The broker feed **accumulates**: each run scans the latest 500 messages per channel, merges new
calls into `brokers.json`, de-dupes on ticker + broker + date + kind and keeps a rolling 120-day
window. Only posts naming one of the 5 companies are kept, so only their PDFs are downloaded and
read by AI (≤30 new per run). A PDF that has already been read is never re-read. For a one-time
deep backfill, use Actions → *Broker feed refresh* → Run workflow with `per_channel=3000` and
`pdf_per_run=100`.

Daily data (`daily-refresh.yml`) and the broker feed (`broker-refresh.yml`) run on cron and
commit the refreshed JSON back to `main`, which auto-deploys. A third workflow
(`snapshots.yml`) runs right after each data refresh and regenerates the per-company
PDF snapshots in `public/snapshots/`, so the emailable one-pagers are always current.

```bash
npm run snapshots        # rebuild all 5 company PDFs into public/snapshots/
node scripts/build-snapshot-pdf.mjs ENTERO   # just one
```

The snapshot is a faithful, self-contained print of the dashboard for one company —
price/volume/delivery with the plain-English accumulation read, every >5% move with the
evidence-only AI explanation, quarterly result reactions, bulk/block deals, the volatility
meter and the live broker calls — built to be sent to a team as a PDF.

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
