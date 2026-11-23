#!/usr/bin/env node
// build-history.mjs -> public/data/history.json
//
// For each of the 5 companies, builds a daily time series merged by date:
//   - close + volume          from Yahoo Finance (v8 chart, ~2 years)
//   - deliveryPct, deliveryQty from NSE sec_bhavdata_full (bhavcopy, EQ series)
//   - bhavcopy close/volume    used as a cross-check / fallback when Yahoo is
//                              missing a day.
//
// A ONE-TIME BACKFILL walks back ~500 trading days of bhavcopy so we start with
// a long delivery history; after that, daily runs just append the newest days.
// Everything is best-effort and guarded: one bad ticker or day never fails the
// whole run, and we never overwrite a good value with an empty one.
//
// Usage:
//   node scripts/build-history.mjs                 # auto: full backfill if thin, else incremental
//   node scripts/build-history.mjs --backfill=500  # force N trading days of bhavcopy
//   BACKFILL_DAYS=30 node scripts/build-history.mjs

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES } from './lib/config.mjs';
import { fetchYahooDaily } from './lib/yahoo.mjs';
import { walkBhavcopy } from './lib/nse.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/history.json');

const YAHOO_LOOKBACK_DAYS = 760; // ~2 years of calendar days
const MAX_ENTRIES_PER_TICKER = 900; // bound the committed file (~3.5y of trading days)
const INCREMENTAL_TRADING_DAYS = 12; // daily top-up window (covers holidays + EOD corrections)
const FULL_BACKFILL_TRADING_DAYS = 500;
const THIN_THRESHOLD = 60; // below this many delivery days, do a full backfill

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const existing = loadExisting();

  // Reconstruct per-ticker date maps from the existing file so we can merge.
  const maps = {}; // key -> Map<isoDate, {close,volume,deliveryPct,deliveryQty}>
  for (const c of COMPANIES) maps[c.key] = new Map();
  rehydrate(existing, maps);

  const existingDeliveryDays = minDeliveryDays(maps);
  const backfillDays = decideBackfill(existingDeliveryDays);
  console.log(
    `Existing delivery history: min ${existingDeliveryDays} days across tickers. ` +
      `Fetching ${backfillDays} trading days of bhavcopy.`
  );

  // ---- 1. Yahoo close + volume (~2 years) ----
  const end = new Date();
  const start = new Date(end.getTime() - YAHOO_LOOKBACK_DAYS * 86400000);
  console.log('\nFetching Yahoo daily bars...');
  for (const c of COMPANIES) {
    try {
      const bars = await fetchYahooDaily(c.yahoo, start, end);
      let applied = 0;
      for (const b of bars) {
        const cur = maps[c.key].get(b.date) || {};
        // Yahoo is authoritative for close/volume; non-null overwrites.
        cur.close = pick(b.close, cur.close);
        cur.volume = pick(b.volume, cur.volume);
        maps[c.key].set(b.date, cur);
        applied++;
      }
      console.log(`  ${c.yahoo.padEnd(14)} ${applied} bars`);
    } catch (err) {
      console.log(`  ${c.yahoo.padEnd(14)} FAIL ${err.message} (keeping existing)`);
    }
  }

  // ---- 2. NSE bhavcopy delivery (backfill or incremental) ----
  console.log(`\nWalking NSE bhavcopy for delivery (${backfillDays} trading days)...`);
  const wanted = new Set(COMPANIES.map((c) => c.nse));
  const nseToKey = Object.fromEntries(COMPANIES.map((c) => [c.nse, c.key]));
  let bhavOk = 0;
  try {
    const { days, got, attempts } = await walkBhavcopy({
      wanted,
      maxTradingDays: backfillDays,
      delayMs: 250,
      log: (m) => process.stdout.write(m + '\n'),
    });
    bhavOk = got;
    console.log(`  Got ${got} bhavcopy files (from ${attempts} weekday attempts).`);
    for (const { iso, rows } of days) {
      for (const [sym, row] of Object.entries(rows)) {
        const key = nseToKey[sym];
        if (!key) continue;
        const cur = maps[key].get(iso) || {};
        // Delivery is only in bhavcopy — guarded so empty never clobbers good.
        cur.deliveryPct = pick(row.deliveryPct, cur.deliveryPct);
        cur.deliveryQty = pick(row.deliveryQty, cur.deliveryQty);
        // Cross-check / fallback: fill close & volume from bhav if Yahoo missed.
        if (cur.close == null) cur.close = pick(row.close, cur.close);
        if (cur.volume == null) cur.volume = pick(row.volume, cur.volume);
        maps[key].set(iso, cur);
      }
    }
  } catch (err) {
    console.log(`  Bhavcopy walk failed: ${err.message} (keeping existing delivery)`);
  }

  // ---- 3. Emit merged, date-sorted arrays ----
  const tickers = {};
  const report = {};
  for (const c of COMPANIES) {
    const dates = [...maps[c.key].keys()].sort();
    const trimmed = dates.slice(-MAX_ENTRIES_PER_TICKER);
    const close = [];
    const volume = [];
    const deliveryPct = [];
    const deliveryQty = [];
    let deliveryDays = 0;
    for (const d of trimmed) {
      const v = maps[c.key].get(d);
      close.push(v.close ?? null);
      volume.push(v.volume ?? null);
      deliveryPct.push(v.deliveryPct ?? null);
      deliveryQty.push(v.deliveryQty ?? null);
      if (v.deliveryPct != null) deliveryDays++;
    }
    repairOutliers(close); // fix occasional Yahoo bad ticks (e.g. 10x spikes)
    tickers[c.key] = {
      name: c.name,
      sector: c.sector,
      dates: trimmed,
      close,
      volume,
      deliveryPct,
      deliveryQty,
    };
    report[c.key] = { total: trimmed.length, deliveryDays, priceDays: close.filter((x) => x != null).length };
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'Yahoo Finance (close, volume) + NSE sec_bhavdata_full (delivery)',
    tickers,
  };
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(payload) + '\n');

  console.log('\n=== history.json written ===');
  for (const c of COMPANIES) {
    const r = report[c.key];
    console.log(
      `  ${c.key.padEnd(10)} ${String(r.total).padStart(4)} days  |  ` +
        `price ${String(r.priceDays).padStart(4)}  |  delivery ${String(r.deliveryDays).padStart(4)}`
    );
  }
  console.log(`  bhavcopy files fetched this run: ${bhavOk}`);
  console.log(`  -> ${OUT_PATH}`);
}

// ---------- helpers ----------
function pick(incoming, existing) {
  return incoming != null ? incoming : existing ?? null;
}

/** Repair isolated bad closes in place: a value that deviates >4x (or <0.25x)
 *  from the median of its nearest non-null neighbours is a data glitch (Yahoo
 *  occasionally reports a close 10x off); replace it with that neighbour median. */
function repairOutliers(close) {
  for (let i = 0; i < close.length; i++) {
    if (close[i] == null) continue;
    const nb = [];
    for (let k = 1; k <= 3 && nb.length < 4; k++) {
      if (close[i - k] != null) nb.push(close[i - k]);
      if (close[i + k] != null) nb.push(close[i + k]);
    }
    if (nb.length < 2) continue;
    nb.sort((a, b) => a - b);
    const med = nb[Math.floor(nb.length / 2)];
    if (med > 0 && (close[i] > 4 * med || close[i] < 0.25 * med)) close[i] = med;
  }
}

function loadExisting() {
  if (!existsSync(OUT_PATH)) return null;
  try {
    const j = JSON.parse(readFileSync(OUT_PATH, 'utf8'));
    return j && j.tickers ? j : null;
  } catch {
    return null;
  }
}

function rehydrate(existing, maps) {
  if (!existing) return;
  for (const c of COMPANIES) {
    const t = existing.tickers?.[c.key];
    if (!t?.dates) continue;
    for (let i = 0; i < t.dates.length; i++) {
      maps[c.key].set(t.dates[i], {
        close: t.close?.[i] ?? null,
        volume: t.volume?.[i] ?? null,
        deliveryPct: t.deliveryPct?.[i] ?? null,
        deliveryQty: t.deliveryQty?.[i] ?? null,
      });
    }
  }
}

function minDeliveryDays(maps) {
  let min = Infinity;
  for (const c of COMPANIES) {
    let n = 0;
    for (const v of maps[c.key].values()) if (v.deliveryPct != null) n++;
    min = Math.min(min, n);
  }
  return Number.isFinite(min) ? min : 0;
}

function decideBackfill(existingDeliveryDays) {
  const arg = process.argv.find((a) => a.startsWith('--backfill='));
  if (arg) return Math.max(1, parseInt(arg.split('=')[1], 10) || FULL_BACKFILL_TRADING_DAYS);
  if (process.env.BACKFILL_DAYS) return Math.max(1, parseInt(process.env.BACKFILL_DAYS, 10) || FULL_BACKFILL_TRADING_DAYS);
  return existingDeliveryDays < THIN_THRESHOLD ? FULL_BACKFILL_TRADING_DAYS : INCREMENTAL_TRADING_DAYS;
}
