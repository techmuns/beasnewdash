#!/usr/bin/env node
// scrape-announcements.mjs -> public/data/announcements.json
//
// Official company filings for the 5 tickers from NSE corporate announcements —
// the PRIMARY, free, official evidence the Big Moves AI explainer reasons from.
// Each: { date, headline, text, url, source }. Best-effort & merge-guarded: NSE
// intermittently blocks datacenter IPs, so a failed ticker keeps its prior data.

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES, sleep } from './lib/config.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/announcements.json');

const LOOKBACK_DAYS = 760;
const MAX_PER_TICKER = 400;
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

function headers(symbol) {
  return {
    'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    accept: 'application/json, */*',
    'accept-language': 'en-US,en;q=0.9',
    referer: `https://www.nseindia.com/get-quotes/equity?symbol=${symbol}`,
  };
}
function parseAnnDate(s) {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})/.exec(String(s || '').trim());
  if (!m) return null;
  const mon = MONTHS[m[2]];
  return mon ? `${m[3]}-${String(mon).padStart(2, '0')}-${m[1]}` : null;
}
function apiDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}
function attachmentUrl(a, symbol) {
  const f = String(a.attchmntFile || a.attFilePath || '').trim();
  if (/^https?:\/\//i.test(f)) return f;
  if (f) return `https://nsearchives.nseindia.com/corporate/${f.replace(/^\/+/, '')}`;
  return `https://www.nseindia.com/companies-listing/corporate-filings-announcements?symbol=${symbol}`;
}

async function fetchNseAnnouncements(symbol, fromIso, toIso) {
  const url =
    `https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=${symbol}` +
    `&from_date=${apiDate(fromIso)}&to_date=${apiDate(toIso)}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers: headers(symbol), signal: AbortSignal.timeout(30000) });
      if (r.status === 200) {
        const t = await r.text();
        if (t.trim().startsWith('[')) {
          const body = JSON.parse(t);
          if (Array.isArray(body)) return body;
        }
      }
    } catch {
      /* retry */
    }
    await sleep(900 * (attempt + 1));
  }
  return null;
}

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const prev = loadJson(OUT_PATH, null);
  const out = { generatedAt: new Date().toISOString(), source: 'NSE corporate announcements (official filings)', tickers: { ...(prev?.tickers || {}) } };
  const today = iso(new Date());
  const from = iso(new Date(Date.now() - LOOKBACK_DAYS * 86400000));

  for (const c of COMPANIES) {
    const body = await fetchNseAnnouncements(c.nse, from, today);
    if (!body) {
      console.log(`  ${c.key.padEnd(10)} NSE blocked/failed — kept ${(out.tickers[c.key] || []).length} prior`);
      await sleep(800);
      continue;
    }
    // merge with prior by date+headline so a transient partial never drops history
    const byKey = new Map();
    for (const a of out.tickers[c.key] || []) byKey.set(`${a.date}|${a.headline}`, a);
    for (const a of body) {
      const date = parseAnnDate(a.an_dt || a.sort_date);
      if (!date) continue;
      const headline = String(a.desc || '').trim() || 'Filing';
      const item = {
        date,
        headline,
        text: String(a.attchmntText || a.sm_name || '').replace(/\s+/g, ' ').trim().slice(0, 300) || null,
        url: attachmentUrl(a, c.nse),
        source: 'NSE',
      };
      byKey.set(`${date}|${headline}`, item);
    }
    out.tickers[c.key] = [...byKey.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, MAX_PER_TICKER);
    console.log(`  ${c.key.padEnd(10)} ${out.tickers[c.key].length} announcements`);
    await sleep(900);
  }

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out) + '\n');
  console.log(`-> ${OUT_PATH}`);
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
