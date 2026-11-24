#!/usr/bin/env node
// build-sectors.mjs -> public/data/sectors.json
//
// "Which sector reacts more?" — the 5 core companies are each in a different
// sector (1 stock each), so a real sector comparison needs peers. For every
// member (cores + a few liquid peers) we compute, SERVER-SIDE ONLY:
//   - earnings reaction: next-trading-day |% move| + volume-vs-20d-avg around
//     each recent result date (result dates from NSE corporate announcements)
//   - policy reaction: |% move| around each RBI / US-Fed decision (events.json)
// then aggregate to the sector. Peers exist ONLY for these aggregates — their
// raw histories are never persisted or shipped to the browser; this one small
// summary file is. Resilient: a peer that fails to fetch is skipped; a sector
// with too few samples is marked lowConfidence, never dropped.

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTORS, sleep } from './lib/config.mjs';
import { fetchYahooDaily } from './lib/yahoo.mjs';
import { fetchAnnouncements, resultDates } from './lib/nse-announcements.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(__dirname, '../public/data');
const OUT_PATH = resolve(DATA, 'sectors.json');

const LOOKBACK_DAYS = 560; // ~1.5 years
const MIN_BARS = 120; // a member with fewer usable bars is skipped
const MAX_QUARTERS = 6; // most recent result dates per member
const LOW_CONFIDENCE_SAMPLES = 8; // pooled earnings samples below this = low confidence
const DELAY_MS = 350;

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const events = loadJson(resolve(DATA, 'events.json'), { events: [] });
  const rbiDates = events.events.filter((e) => e.kind === 'RBI').map((e) => e.date);
  const fedDates = events.events.filter((e) => e.kind === 'FED').map((e) => e.date);

  const end = new Date();
  const start = new Date(end.getTime() - LOOKBACK_DAYS * 86400000);
  const fromIso = iso(start);
  const toIso = iso(end);

  const sectorsOut = {};
  for (const [sector, def] of Object.entries(SECTORS)) {
    console.log(`\n=== ${sector} ===`);
    const perMember = [];
    const skipped = [];
    const pool = { earnAbs: [], earnVol: [], rbiAbs: [], fedAbs: [] };

    for (const m of def.members) {
      try {
        const bars = await fetchYahooDaily(m.yahoo, start, end); // ascending by date
        if (bars.length < MIN_BARS) {
          skipped.push({ ticker: m.nse, reason: `only ${bars.length} bars` });
          console.log(`  ${m.nse.padEnd(11)} SKIP (${bars.length} bars)`);
          await sleep(DELAY_MS);
          continue;
        }
        const first = bars[0].date;
        const last = bars[bars.length - 1].date;

        // result dates from NSE announcements (deduped to ~quarterly cadence)
        let earnDates = [];
        try {
          const ann = await fetchAnnouncements(m.nse, fromIso, toIso);
          earnDates = quarterlyDedupe(resultDates(ann).filter((d) => d >= first && d <= last));
        } catch {
          /* no result dates — earnings reaction stays empty for this member */
        }

        const earn = earnDates.map((d) => reactionAt(bars, d, 'next')).filter(Boolean);
        const rbi = rbiDates.filter((d) => d >= first && d <= last).map((d) => reactionAt(bars, d, 'onOrAfter')).filter(Boolean);
        const fed = fedDates.filter((d) => d >= first && d <= last).map((d) => reactionAt(bars, d, 'onOrAfter')).filter(Boolean);

        for (const r of earn) { pool.earnAbs.push(r.absMove); if (r.volX != null) pool.earnVol.push(r.volX); }
        for (const r of rbi) pool.rbiAbs.push(r.absMove);
        for (const r of fed) pool.fedAbs.push(r.absMove);

        perMember.push({
          ticker: m.nse,
          name: m.name,
          core: !!m.core,
          earningsAvgAbsMovePct: round(mean(earn.map((r) => r.absMove)), 2),
          earningsVolSpikeX: round(mean(earn.map((r) => r.volX).filter((x) => x != null)), 1),
          earningsN: earn.length,
          rbiAvgAbsMovePct: round(mean(rbi.map((r) => r.absMove)), 2),
          rbiN: rbi.length,
          fedAvgAbsMovePct: round(mean(fed.map((r) => r.absMove)), 2),
          fedN: fed.length,
        });
        console.log(`  ${m.nse.padEnd(11)} ${m.core ? '★ core' : 'peer  '}  earnings ${earn.length}q avg ±${round(mean(earn.map((r) => r.absMove)), 1)}%  rbi ${rbi.length}  fed ${fed.length}`);
      } catch (err) {
        skipped.push({ ticker: m.nse, reason: err.message.slice(0, 60) });
        console.log(`  ${m.nse.padEnd(11)} FAIL ${err.message.slice(0, 50)}`);
      }
      await sleep(DELAY_MS);
    }

    sectorsOut[sector] = {
      color: def.color,
      members: perMember.map((p) => ({ ticker: p.ticker, name: p.name, core: p.core })),
      earnings: { avgAbsMovePct: round(mean(pool.earnAbs), 2), avgVolumeSpikeX: round(mean(pool.earnVol), 1), quarters: pool.earnAbs.length },
      events: {
        RBI: { avgAbsMovePct: round(mean(pool.rbiAbs), 2), n: pool.rbiAbs.length },
        FED: { avgAbsMovePct: round(mean(pool.fedAbs), 2), n: pool.fedAbs.length },
      },
      perMember,
      lowConfidence: perMember.length < 2 || pool.earnAbs.length < LOW_CONFIDENCE_SAMPLES,
      skipped,
    };
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    source:
      'Yahoo Finance (member price/volume) + NSE corporate announcements (result dates) + events.json (RBI/FOMC). ' +
      'Peers are used only for sector aggregates; their raw histories are not shipped.',
    note: 'Reaction = absolute % move on the next trading day after a result (announced post-close), and on the RBI/Fed decision day.',
    sectors: sectorsOut,
  };
  mkdirSync(DATA, { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(payload) + '\n');

  console.log('\n=== sectors.json — earnings-reaction ranking ===');
  const ranked = Object.entries(sectorsOut)
    .map(([s, v]) => ({ s, m: v.earnings.avgAbsMovePct, q: v.earnings.quarters, low: v.lowConfidence }))
    .sort((a, b) => (b.m ?? 0) - (a.m ?? 0));
  for (const r of ranked) console.log(`  ${r.s.padEnd(20)} ±${r.m}%  (${r.q} samples${r.low ? ', low-confidence' : ''})`);
  console.log(`  -> ${OUT_PATH}`);
}

// ---------- reaction math ----------
function reactionAt(bars, date, mode) {
  // bars ascending by date. 'next' = first day strictly after `date` (post-close
  // earnings); 'onOrAfter' = the decision day itself (policy events).
  const i = mode === 'next' ? bars.findIndex((b) => b.date > date) : bars.findIndex((b) => b.date >= date);
  if (i <= 0) return null;
  const close = bars[i].close;
  const prev = bars[i - 1].close;
  if (close == null || prev == null || prev === 0) return null;
  const absMove = Math.abs(((close - prev) / prev) * 100);
  const vols = [];
  for (let j = i - 1; j >= 0 && vols.length < 20; j--) if (bars[j].volume != null) vols.push(bars[j].volume);
  const avg = vols.length >= 5 ? vols.reduce((a, b) => a + b, 0) / vols.length : null;
  const volX = avg && bars[i].volume != null ? bars[i].volume / avg : null;
  return { absMove, volX };
}

// Keep result-announcement dates ≥50 days apart (one per quarter), newest first.
function quarterlyDedupe(datesDescOrAny) {
  const dates = [...new Set(datesDescOrAny)].sort((a, b) => (a < b ? 1 : -1));
  const kept = [];
  for (const d of dates) {
    const t = Date.parse(`${d}T00:00:00Z`);
    if (kept.every((k) => Math.abs(Date.parse(`${k}T00:00:00Z`) - t) >= 50 * 86400000)) kept.push(d);
    if (kept.length >= MAX_QUARTERS) break;
  }
  return kept;
}

function mean(xs) {
  const a = xs.filter((x) => x != null && isFinite(x));
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}
function round(n, d = 2) {
  if (n == null || !isFinite(n)) return null;
  const m = Math.pow(10, d);
  return Math.round(n * m) / m;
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
