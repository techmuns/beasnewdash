#!/usr/bin/env node
// build-metadata.mjs -> public/data/metadata.json
// Small freshness manifest the dashboard header and the worker /api/health read.

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES } from './lib/config.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '../public/data');
const OUT_PATH = resolve(DATA_DIR, 'metadata.json');

function readDate(file) {
  const p = resolve(DATA_DIR, file);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'))?.generatedAt ?? null;
  } catch {
    return null;
  }
}

// Report the date range actually covered by history.json.
function historyRange() {
  const p = resolve(DATA_DIR, 'history.json');
  if (!existsSync(p)) return { from: null, to: null, tradingDays: 0 };
  try {
    const j = JSON.parse(readFileSync(p, 'utf8'));
    let from = null;
    let to = null;
    let maxLen = 0;
    for (const c of COMPANIES) {
      const d = j.tickers?.[c.key]?.dates || [];
      if (!d.length) continue;
      maxLen = Math.max(maxLen, d.length);
      if (from == null || d[0] < from) from = d[0];
      if (to == null || d[d.length - 1] > to) to = d[d.length - 1];
    }
    return { from, to, tradingDays: maxLen };
  } catch {
    return { from: null, to: null, tradingDays: 0 };
  }
}

const range = historyRange();
const payload = {
  generatedAt: new Date().toISOString(),
  phase: 1,
  tickers: COMPANIES.map((c) => ({ key: c.key, name: c.name, nse: c.nse, sector: c.sector })),
  dateRange: { from: range.from, to: range.to },
  tradingDays: range.tradingDays,
  feeds: {
    history: readDate('history.json'),
    fundamentals: readDate('fundamentals.json'),
    deals: readDate('deals.json'),
    results: readDate('results.json'),
    events: readDate('events.json'),
    sectors: readDate('sectors.json'),
    announcements: readDate('announcements.json'),
    bigMoves: readDate('big-moves.json'),
    brokers: readDate('brokers.json'),
    vix: readDate('vix.json'),
  },
  sources: [
    'Yahoo Finance — daily close, volume & India VIX',
    'NSE sec_bhavdata_full — delivery quantity & %',
    'NSE bulk/block deals + corporate announcements',
    'Moneycontrol / screener.in — company fundamentals & quarterly results',
    'Public @researchreportss Telegram — broker calls (Phase 3: live feed)',
  ],
};

mkdirSync(DATA_DIR, { recursive: true });
writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2) + '\n');
console.log(`metadata.json written: ${range.tradingDays} trading days, ${range.from} → ${range.to}`);
console.log(`-> ${OUT_PATH}`);
