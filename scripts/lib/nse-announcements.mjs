// NSE corporate announcements — public API, used to date each quarterly result.
// From a datacenter IP the plain browser headers below are accepted.
import { sleep } from './config.mjs';

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

function headers(symbol) {
  return {
    'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    accept: 'application/json, */*',
    'accept-language': 'en-US,en;q=0.9',
    referer: `https://www.nseindia.com/get-quotes/equity?symbol=${symbol}`,
  };
}

/** "23-Oct-2026 18:00:00" -> "2026-10-23". */
export function parseAnnDate(s) {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})/.exec(String(s || '').trim());
  if (!m) return null;
  const mon = MONTHS[m[2]];
  if (!mon) return null;
  return `${m[3]}-${String(mon).padStart(2, '0')}-${m[1]}`;
}

/** DD-MM-YYYY for the API query. */
function apiDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

/**
 * Fetch corporate announcements for a symbol in [fromIso, toIso].
 * Returns [{ date, desc, text }] (best-effort; [] on failure).
 */
export async function fetchAnnouncements(symbol, fromIso, toIso) {
  const url =
    `https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=${symbol}` +
    `&from_date=${apiDate(fromIso)}&to_date=${apiDate(toIso)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: headers(symbol), signal: AbortSignal.timeout(30000) });
      if (r.status !== 200) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      const body = await r.json();
      if (!Array.isArray(body)) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      return body
        .map((a) => ({
          date: parseAnnDate(a.an_dt || a.sort_date || a.dt),
          desc: String(a.desc || '').trim(),
          text: String(a.attchmntText || a.sm_name || '').trim(),
        }))
        .filter((a) => a.date);
    } catch {
      await sleep(600 * (attempt + 1));
    }
  }
  return [];
}

const RESULT_DESC = /financial result|financial results/i;
const RESULT_CONTEXT = /unaudited|audited|financial result|standalone|consolidated|quarter/i;

/** Candidate result-announcement dates (newest first), from a set of announcements. */
export function resultDates(announcements) {
  const out = new Set();
  for (const a of announcements) {
    const isResult =
      RESULT_DESC.test(a.desc) ||
      (/board meeting/i.test(a.desc) && RESULT_CONTEXT.test(a.text));
    if (isResult) out.add(a.date);
  }
  return [...out].sort((x, y) => (x < y ? 1 : -1));
}

/**
 * Pick the result date for a quarter that ended on `endDate`. Indian companies
 * announce ~25-90 days after quarter end; we take the candidate inside a wide
 * window closest to the typical ~45-day mark. Returns null if none qualifies.
 */
export function matchResultDate(endDate, candidates) {
  const end = Date.parse(`${endDate}T00:00:00Z`);
  const lo = end + 12 * 86400000;
  const hi = end + 130 * 86400000;
  let best = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const t = Date.parse(`${c}T00:00:00Z`);
    if (t < lo || t > hi) continue;
    const dist = Math.abs(t - (end + 45 * 86400000));
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best;
}
