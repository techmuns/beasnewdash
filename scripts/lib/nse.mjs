// NSE sec_bhavdata_full helpers — delivery quantity & percentage per EQ symbol.
// Pattern adapted from klpdash (screener-test/scrape-technicals.mjs), extended to
// capture TTL_TRD_QNTY, DELIV_QTY, DELIV_PER and CLOSE_PRICE (not just DELIV_PER).
import { sleep } from './config.mjs';

export const NSE_HEADERS = {
  // NSE rejects requests without a believable browser identity.
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'text/csv, */*; q=0.01',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: 'https://www.nseindia.com/all-reports',
};

/** Date -> "DDMMYYYY" in UTC (matches the bhavcopy file naming). */
export function ddmmyyyy(date) {
  const d = String(date.getUTCDate()).padStart(2, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${d}${m}${date.getUTCFullYear()}`;
}

/** Date -> "YYYY-MM-DD" (our canonical date axis). */
export function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Download one day's sec_bhavdata_full CSV. NSE has shuffled the host a few
 * times, so try the current archive host then the legacy one. Returns the raw
 * CSV text, or null if the file is missing (holiday) or blocked.
 */
export async function fetchBhavDelivery(date) {
  const stamp = ddmmyyyy(date);
  const urls = [
    `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${stamp}.csv`,
    `https://archives.nseindia.com/products/content/sec_bhavdata_full_${stamp}.csv`,
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: NSE_HEADERS });
      if (r.status !== 200) continue;
      const text = await r.text();
      if (text.length < 500 || !/SYMBOL/i.test(text)) continue;
      return text;
    } catch {
      /* try next host */
    }
  }
  return null;
}

/**
 * Parse sec_bhavdata_full for the EQ and BE series. Returns { SYMBOL: {volume,
 * deliveryQty, deliveryPct, close} }. Columns captured:
 *   TTL_TRD_QNTY -> volume, DELIV_QTY -> deliveryQty,
 *   DELIV_PER    -> deliveryPct, CLOSE_PRICE -> close.
 * NSE pads cells with a leading space, so every value is trimmed before parse.
 */
export function parseDeliveryCSV(csv) {
  const lines = csv.split(/\r?\n/);
  if (lines.length < 2) return null;
  const headers = lines[0].split(',').map((h) => h.trim().toUpperCase());
  const col = (name) => headers.indexOf(name);
  const symIdx = col('SYMBOL');
  const serIdx = col('SERIES');
  const volIdx = col('TTL_TRD_QNTY');
  const dqIdx = col('DELIV_QTY');
  const dpIdx = col('DELIV_PER');
  const clIdx = col('CLOSE_PRICE');
  if (symIdx < 0 || serIdx < 0 || dpIdx < 0) return null;

  const numAt = (cells, i) => {
    if (i < 0 || i >= cells.length) return null;
    const s = String(cells[i]).trim();
    if (!s || s === '-') return null;
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  };

  const out = {};
  const keptSeries = {}; // sym -> the series we stored ('EQ' wins over 'BE')
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',');
    if (cells.length <= dpIdx) continue;
    // Keep normal 'EQ' AND Trade-to-Trade 'BE' (NSE shifts volatile small-caps
    // like E2E into BE for stretches; same columns, same meaning). If a symbol
    // somehow appears in both on one day, prefer EQ.
    const series = String(cells[serIdx]).trim();
    if (series !== 'EQ' && series !== 'BE') continue;
    const sym = String(cells[symIdx]).trim().toUpperCase();
    if (!sym) continue;
    if (keptSeries[sym] === 'EQ' && series === 'BE') continue;
    const volume = numAt(cells, volIdx);
    let deliveryPct = numAt(cells, dpIdx);
    let deliveryQty = numAt(cells, dqIdx);
    // Trade-to-Trade (BE): intraday netting is barred, so every traded share is
    // delivered — delivery is 100% by rule. NSE leaves DELIV_QTY/DELIV_PER blank
    // ("-") on these rows, so fill delivery as 100% of the day's volume.
    if (series === 'BE' && deliveryPct == null) {
      deliveryPct = 100;
      if (deliveryQty == null) deliveryQty = volume;
    }
    out[sym] = {
      volume,
      deliveryQty,
      deliveryPct,
      close: numAt(cells, clIdx),
    };
    keptSeries[sym] = series;
  }
  return out;
}

/** Walk back `limit` trading days (skipping weekends), fetching bhavcopy for a
 *  subset of symbols. Calls onDay(isoDate, rowsForSymbols) for each file found.
 *  `wanted` is a Set of NSE symbols to keep. Polite: NSE_HEADERS + delayMs. */
export async function walkBhavcopy({ wanted, maxTradingDays, delayMs = 250, log = () => {} }) {
  const today = new Date();
  let got = 0;
  let attempts = 0;
  const days = [];
  // generous calendar-day ceiling to reach the requested trading-day count
  const calendarCeiling = Math.ceil(maxTradingDays * 1.7) + 40;
  for (let back = 1; back <= calendarCeiling && got < maxTradingDays; back++) {
    const date = new Date(today.getTime() - back * 86400000);
    const dow = date.getUTCDay();
    if (dow === 0 || dow === 6) continue; // skip weekends before fetching
    attempts++;
    const csv = await fetchBhavDelivery(date);
    if (!csv) {
      await sleep(delayMs);
      continue; // holiday or blocked — move on
    }
    const parsed = parseDeliveryCSV(csv);
    if (!parsed) {
      await sleep(delayMs);
      continue;
    }
    const iso = isoDate(date);
    const rows = {};
    let kept = 0;
    for (const sym of wanted) {
      if (parsed[sym]) {
        rows[sym] = parsed[sym];
        kept++;
      }
    }
    days.push({ iso, rows });
    got++;
    log(`  ${ddmmyyyy(date)} (${iso}) ok — ${kept}/${wanted.size} symbols`);
    await sleep(delayMs);
  }
  return { days, got, attempts };
}
