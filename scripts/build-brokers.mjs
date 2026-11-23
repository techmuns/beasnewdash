#!/usr/bin/env node
// build-brokers.mjs -> public/data/brokers.json
//
// Broker research calls for the 5 companies, parsed from the PUBLIC
// @researchreportss Telegram channel (text only, no login). Walks back from the
// latest message, parses each post's own words, resolves company names to our 5
// tickers, and keeps a rolling window. If a field isn't stated in a post it is
// null — never invented.
//
// NOTE ON THIS ENVIRONMENT: from a datacenter IP, t.me's public embed for this
// channel returns the message bubble WITHOUT its text/caption (content-protected
// posts, mostly PDFs), so the text scrape resolves nothing. The pipeline is
// correct and will populate where the embed exposes text; the live/authenticated
// Telegram feed is a Phase-3 task. The output honestly reflects what was found.
//
// Usage: node scripts/build-brokers.mjs   [BROKER_SCAN=300] [WINDOW_DAYS=120]

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES, sleep } from './lib/config.mjs';
import { findLatestId, fetchPost } from './lib/telegram.mjs';
import { parseBrokerPost, resolveTicker, brokerCall } from './lib/broker-parse.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/brokers.json');

const CHANNEL = 'researchreportss';
const SCAN = Number(process.env.BROKER_SCAN || 300); // messages to walk back
const WINDOW_DAYS = Number(process.env.WINDOW_DAYS || 120);
const DELAY_MS = 110;

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const prev = loadJson(OUT_PATH, null);
  console.log(`Finding latest id on @${CHANNEL}…`);
  let latest = null;
  try {
    latest = await findLatestId(CHANNEL);
  } catch (e) {
    console.log(`  findLatestId failed: ${e.message}`);
  }
  if (!latest) {
    console.log('Could not locate the channel head — keeping previous brokers.json.');
    if (prev) return; // keep prior
  }
  console.log(`  latest id ≈ ${latest}`);

  const calls = [];
  let scanned = 0;
  let withText = 0;
  for (let id = latest; id && id > latest - SCAN && id > 0; id--) {
    const r = await fetchPost(CHANNEL, id);
    if (r.state === 'post') {
      scanned++;
      if (r.post.text) withText++;
      for (const rep of parseBrokerPost(r.post)) {
        const ticker = resolveTicker(rep.named);
        if (!ticker) continue;
        calls.push({
          date: (rep.publishedAt || '').slice(0, 10) || null,
          broker: rep.broker,
          ticker,
          rating: rep.rating,
          stance: rep.stance,
          targetPrice: rep.target ?? null,
          upsidePct: rep.upsidePct ?? null,
          headline: headlineOf(rep),
          url: rep.url,
        });
      }
    }
    await sleep(DELAY_MS);
  }

  // Rolling window relative to the newest call we actually have.
  const newest = calls.map((c) => c.date).filter(Boolean).sort().at(-1);
  const cutoff = newest ? iso(new Date(Date.parse(`${newest}T00:00:00Z`) - WINDOW_DAYS * 86400000)) : null;
  const windowed = cutoff ? calls.filter((c) => c.date && c.date >= cutoff) : calls;

  const tickers = {};
  for (const c of COMPANIES) tickers[c.key] = [];
  for (const call of windowed) tickers[call.ticker]?.push(call);
  for (const c of COMPANIES) tickers[c.key].sort((a, b) => (a.date < b.date ? 1 : -1));

  const total = windowed.length;
  const payload = {
    generatedAt: new Date().toISOString(),
    source: `Public Telegram @${CHANNEL} (t.me embed, text only)`,
    channel: CHANNEL,
    latestId: latest ?? prev?.latestId ?? null,
    windowDays: WINDOW_DAYS,
    note:
      total > 0
        ? null
        : `No broker calls resolved from the public embed in this environment (${withText}/${scanned} scanned posts exposed text). A live/authenticated Telegram feed is a Phase-3 task.`,
    tickers,
  };
  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(payload) + '\n');

  console.log(`\n=== brokers.json written ===`);
  console.log(`  scanned ${scanned} posts (${withText} had text), ${calls.length} resolved to our 5, ${total} in window`);
  for (const c of COMPANIES) console.log(`  ${c.key.padEnd(10)} ${tickers[c.key].length} calls`);
  console.log(`  -> ${OUT_PATH}`);
}

function headlineOf(rep) {
  const call = brokerCall(rep);
  if (rep.kind === 'initiation') return `${rep.broker} initiated coverage${call ? ` — ${call}` : ''}`;
  if (call) return `${rep.broker}: ${call}`;
  if (rep.points) return `${rep.broker}: ${rep.points.slice(0, 90)}`;
  return `${rep.broker} published a report`;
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
