#!/usr/bin/env node
// build-deals.mjs -> public/data/deals.json
//
// Bulk & block deals for the 5 NSE symbols, from NSE's public historicalOR CSV
// export. Backfills history in date slices then appends recent days; everything
// is best-effort and merge-guarded so one bad slice never drops retained deals.
// For each deal we attach the "post-deal 5-day price change %" looked up in
// history.json (the day of the deal's close vs the close ~5 trading days later).
//
// Usage:
//   node scripts/build-deals.mjs                 # auto: full backfill if thin, else recent slices
//   node scripts/build-deals.mjs --backfill=730  # force N days of history
//   BACKFILL_DAYS=60 node scripts/build-deals.mjs

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES, NSE_TO_KEY, sleep } from './lib/config.mjs';
import { fetchDealsCSV, parseDealsCSV } from './lib/nse-deals.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/deals.json');
const HISTORY_PATH = resolve(__dirname, '../public/data/history.json');

const FULL_BACKFILL_DAYS = 730; // ~2 years
const INCREMENTAL_DAYS = 45;
const THIN_THRESHOLD = 5; // below this many total deals, do a full backfill
const SLICE_DAYS = 40; // NSE export window per request
const DELAY_MS = 900;

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const existing = loadJson(OUT_PATH, null);
  const history = loadJson(HISTORY_PATH, null);
  const wanted = new Set(COMPANIES.map((c) => c.nse));

  // Rehydrate existing deals into a dedup map (key: date|symbol|client|side|qty|price|type).
  const deals = new Map();
  if (existing?.tickers) {
    for (const c of COMPANIES) {
      for (const d of existing.tickers[c.key] || []) deals.set(dealKey(d, c.nse), { ...d, _sym: c.nse });
    }
  }

  const existingCount = deals.size;
  const backfillDays = decideBackfill(existingCount);
  const today = new Date();
  const start = new Date(today.getTime() - backfillDays * 86400000);
  console.log(`Existing deals: ${existingCount}. Fetching ${backfillDays} days of bulk+block deals.`);

  let slices = 0;
  let fetchedRows = 0;
  for (const kind of ['bulk', 'block']) {
    let from = new Date(start);
    while (from <= today) {
      const to = new Date(Math.min(from.getTime() + (SLICE_DAYS - 1) * 86400000, today.getTime()));
      const fromIso = iso(from);
      const toIso = iso(to);
      const csv = await fetchDealsCSV(kind, fromIso, toIso);
      if (csv) {
        const rows = parseDealsCSV(csv, kind, wanted);
        for (const d of rows) {
          deals.set(dealKey(d, d.symbol), { ...d, _sym: d.symbol });
          fetchedRows++;
        }
        console.log(`  ${kind.padEnd(5)} ${fromIso}..${toIso}: ${rows.length} of our-5 rows`);
      } else {
        console.log(`  ${kind.padEnd(5)} ${fromIso}..${toIso}: fetch failed (kept prior)`);
      }
      slices++;
      from = new Date(to.getTime() + 86400000);
      await sleep(DELAY_MS);
    }
  }

  // Group by company key, newest first, and attach the 5-day after-deal move.
  const tickers = {};
  const report = {};
  for (const c of COMPANIES) tickers[c.key] = [];
  for (const d of deals.values()) {
    const key = NSE_TO_KEY[d._sym];
    if (!key) continue;
    tickers[key].push({
      date: d.date,
      clientName: d.clientName ?? null,
      side: d.side ?? null,
      quantity: d.quantity ?? null,
      price: d.price ?? null,
      dealType: d.dealType,
      after5dPct: after5dMove(history, key, d.date, d.price),
    });
  }
  for (const c of COMPANIES) {
    tickers[c.key].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    report[c.key] = {
      total: tickers[c.key].length,
      bulk: tickers[c.key].filter((x) => x.dealType === 'bulk').length,
      block: tickers[c.key].filter((x) => x.dealType === 'block').length,
    };
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'NSE bulk & block deals (nseindia.com/api/historicalOR/bulk-block-short-deals)',
    tickers,
  };
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(payload) + '\n');

  console.log('\n=== deals.json written ===');
  for (const c of COMPANIES) {
    const r = report[c.key];
    console.log(`  ${c.key.padEnd(10)} ${String(r.total).padStart(3)} deals  (bulk ${r.bulk}, block ${r.block})`);
  }
  console.log(`  slices fetched: ${slices}, our-5 rows seen this run: ${fetchedRows}`);
  console.log(`  -> ${OUT_PATH}`);
}

// ---------- helpers ----------
function dealKey(d, sym) {
  return [d.date, sym, (d.clientName || '').toLowerCase(), d.side, d.quantity, d.price, d.dealType].join('|');
}

/** Close on/after dealDate vs close ~5 trading days later, as a %. */
function after5dMove(history, key, dealDate, dealPrice) {
  const t = history?.tickers?.[key];
  if (!t?.dates?.length) return null;
  const dates = t.dates;
  // first trading day on/after the deal date
  let i = dates.findIndex((d) => d >= dealDate);
  if (i < 0) return null;
  const base = t.close[i] ?? dealPrice;
  const j = i + 5;
  if (j >= dates.length) return null; // not enough forward data yet
  const later = t.close[j];
  if (base == null || later == null || base === 0) return null;
  return Math.round(((later - base) / base) * 1000) / 10;
}

function decideBackfill(existingCount) {
  const arg = process.argv.find((a) => a.startsWith('--backfill='));
  if (arg) return Math.max(1, parseInt(arg.split('=')[1], 10) || FULL_BACKFILL_DAYS);
  if (process.env.BACKFILL_DAYS) return Math.max(1, parseInt(process.env.BACKFILL_DAYS, 10) || FULL_BACKFILL_DAYS);
  return existingCount < THIN_THRESHOLD ? FULL_BACKFILL_DAYS : INCREMENTAL_DAYS;
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}
function loadJson(p, fb) {
  if (!existsSync(p)) return fb;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return fb;
  }
}
