#!/usr/bin/env node
// build-results.mjs -> public/data/results.json
//
// Quarterly results per ticker, built from three public sources:
//   - figures (revenue, net profit) per quarter  — screener.in quarterly table
//   - the result announcement date               — NSE corporate announcements
//   - the market's reaction to each result        — our own history.json
//
// YoY growth is this quarter vs the SAME quarter a year earlier (i vs i-4). Each
// quarter is tagged Strong / Mixed / Weak honestly, from YoY alone (no analyst
// consensus). The reaction is the next-trading-day move after the result date
// (Indian results are usually announced after the close), with the volume spike
// vs its 20-day normal and that day's delivery %.

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES, sleep } from './lib/config.mjs';
import { fetchBestQuarters } from './lib/screener.mjs';
import { fetchAnnouncements, resultDates, matchResultDate } from './lib/nse-announcements.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/results.json');
const HISTORY_PATH = resolve(__dirname, '../public/data/history.json');

const KEEP_QUARTERS = 8;

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const history = loadJson(HISTORY_PATH, null);
  const prev = loadJson(OUT_PATH, null);
  const tickers = { ...(prev?.tickers || {}) };
  const report = {};

  const today = iso(new Date());
  const twoYrsAgo = iso(new Date(Date.now() - 760 * 86400000));

  for (const c of COMPANIES) {
    try {
      const { quarters, basis } = await fetchBestQuarters(c.nse); // oldest-first
      if (!quarters.length) throw new Error('no quarterly table');

      // result dates from NSE (best-effort; reaction degrades to null if absent)
      let candidates = [];
      try {
        const ann = await fetchAnnouncements(c.nse, twoYrsAgo, today);
        candidates = resultDates(ann);
      } catch {
        /* keep empty */
      }

      // Match result dates newest-quarter-first, each announcement date used once,
      // so two quarters never share a date (and thus a reaction).
      const used = new Set();
      const resultDateByIdx = {};
      for (let i = quarters.length - 1; i >= 0; i--) {
        const avail = candidates.filter((c2) => !used.has(c2));
        const picked = matchResultDate(quarters[i].endDate, avail);
        if (picked) {
          used.add(picked);
          resultDateByIdx[i] = picked;
        }
      }

      const rows = [];
      for (let i = 0; i < quarters.length; i++) {
        const q = quarters[i];
        const py = quarters[i - 4]; // same quarter, prior year
        const revenueYoYPct = yoy(q.revenue, py?.revenue);
        const profitYoYPct = yoy(q.netProfit, py?.netProfit);
        const tag = classify(q, py, revenueYoYPct, profitYoYPct);
        const resultDate = resultDateByIdx[i] ?? null;
        rows.push({
          quarter: q.label,
          resultDate,
          revenue: q.revenue,
          netProfit: q.netProfit,
          revenueYoYPct,
          profitYoYPct,
          tag,
          reaction: reactionFor(history, c.key, resultDate),
        });
      }

      const kept = rows.slice(-KEEP_QUARTERS).reverse(); // newest first
      tickers[c.key] = kept;
      const dated = kept.filter((r) => r.resultDate).length;
      report[c.key] = { quarters: kept.length, dated, tags: tally(kept.map((r) => r.tag)) };
      console.log(`  ${c.key.padEnd(10)} [${basis}] ${kept.length} quarters, ${dated} dated, latest ${kept[0]?.quarter}`);
    } catch (err) {
      if (!tickers[c.key]) tickers[c.key] = [];
      console.log(`  ${c.key.padEnd(10)} FAIL ${err.message} (kept previous)`);
    }
    await sleep(700);
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'screener.in (quarterly revenue & net profit, ₹ crore) + NSE announcements (result dates) + history.json (reaction)',
    reactionConvention: 'Next trading day after the result date (Indian results are usually announced after the close).',
    tickers,
  };
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(payload) + '\n');
  console.log(`\n-> ${OUT_PATH}`);
}

// ---------- helpers ----------
function yoy(cur, prior) {
  if (cur == null || prior == null) return null;
  if (prior <= 0) return null; // a % across zero/prior-loss isn't an honest growth rate
  if (cur < 0) return null; // slipped to a loss — show the raw figure + tag, not a %
  return Math.round(((cur - prior) / prior) * 1000) / 10;
}

// Tiers: Strong (both up strongly) · Solid (steady double-digit, esp. profit) ·
// Mixed (positive but modest/uneven) · Weak (profit or revenue fell). The Solid
// tier means a big bank growing profit ~13% isn't lumped in with flat quarters.
function classify(q, py, revYoY, profitYoY) {
  if (!py) return 'Mixed';
  const revUp = revYoY != null ? revYoY > 0 : q.revenue > py.revenue;
  const profUp = profitYoY != null ? profitYoY > 0 : q.netProfit > py.netProfit;
  if (q.netProfit != null && q.netProfit < 0) return 'Weak'; // a loss
  if (!profUp || !revUp) return 'Weak';
  if (revYoY != null && profitYoY != null) {
    if (revYoY >= 15 && profitYoY >= 20) return 'Strong';
    if (profitYoY >= 10 && revYoY >= 5) return 'Solid';
    return 'Mixed';
  }
  // YoY unavailable on one side — fall back to raw direction strength
  const profStrong = q.netProfit > py.netProfit * 1.18;
  const revStrong = py.revenue && q.revenue / py.revenue >= 1.12;
  if (profStrong && revStrong) return 'Strong';
  if (profStrong) return 'Solid';
  return 'Mixed';
}

/** Next-trading-day reaction to a result landing on `resultDate`. */
function reactionFor(history, key, resultDate) {
  const empty = { priceMovePct: null, volumeSpikeX: null, deliveryPct: null, reactDate: null };
  if (!resultDate) return empty;
  const t = history?.tickers?.[key];
  if (!t?.dates?.length) return empty;
  const dates = t.dates;
  // first trading day STRICTLY after the result date (post-close announcement)
  let r = dates.findIndex((d) => d > resultDate);
  if (r <= 0) return empty; // need a prior day to measure from
  const prevClose = t.close[r - 1];
  const close = t.close[r];
  if (prevClose == null || close == null || prevClose === 0) return empty;
  const priceMovePct = Math.round(((close - prevClose) / prevClose) * 1000) / 10;
  // volume vs trailing 20-day average
  const prevVols = [];
  for (let j = r - 1; j >= 0 && prevVols.length < 20; j--) if (t.volume[j] != null) prevVols.push(t.volume[j]);
  const avg = prevVols.length >= 5 ? prevVols.reduce((a, b) => a + b, 0) / prevVols.length : null;
  const volumeSpikeX = avg && t.volume[r] != null ? Math.round((t.volume[r] / avg) * 10) / 10 : null;
  return {
    priceMovePct,
    volumeSpikeX,
    deliveryPct: t.deliveryPct[r] ?? null,
    reactDate: dates[r],
  };
}

function tally(tags) {
  const o = {};
  for (const t of tags) o[t] = (o[t] || 0) + 1;
  return o;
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
