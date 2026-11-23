#!/usr/bin/env node
// build-vix.mjs -> public/data/vix.json
//
// Daily India VIX (^INDIAVIX) from Yahoo, ~2 years. India VIX is the market's
// "fear gauge" — how much swing traders expect. Collected now; Phase 3's
// volatility view reads it. Merge-guarded so a failed fetch keeps prior data.

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchYahooDaily } from './lib/yahoo.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/vix.json');
const LOOKBACK_DAYS = 760;
const MAX_ENTRIES = 900;

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  // rehydrate existing so a bad fetch never shortens the series
  const map = new Map();
  if (existsSync(OUT_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(OUT_PATH, 'utf8'));
      (prev.dates || []).forEach((d, i) => map.set(d, prev.close[i]));
    } catch {
      /* start fresh */
    }
  }

  const end = new Date();
  const start = new Date(end.getTime() - LOOKBACK_DAYS * 86400000);
  try {
    const bars = await fetchYahooDaily('^INDIAVIX', start, end);
    for (const b of bars) if (b.close != null) map.set(b.date, Math.round(b.close * 100) / 100);
    console.log(`India VIX: ${bars.length} bars fetched`);
  } catch (err) {
    console.log(`India VIX fetch failed: ${err.message} (keeping prior)`);
  }

  const dates = [...map.keys()].sort().slice(-MAX_ENTRIES);
  const close = dates.map((d) => map.get(d) ?? null);

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'Yahoo Finance ^INDIAVIX (India VIX, daily close)',
    dates,
    close,
  };
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(payload) + '\n');
  console.log(`vix.json written: ${dates.length} days, ${dates[0]} → ${dates.at(-1)}, latest ${close.at(-1)}`);
  console.log(`-> ${OUT_PATH}`);
}
