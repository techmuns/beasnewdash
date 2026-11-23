// Yahoo Finance v8 chart API — public, no auth. Daily OHLCV bars.
// Pattern adapted from klpdash (fetchBars), simplified to date/close/volume.
import { sleep } from './config.mjs';

/**
 * Fetch daily bars for a Yahoo symbol between start and end (Date objects).
 * Returns an array of { date:"YYYY-MM-DD", close, volume } with nulls dropped.
 * Retries rate-limits/transient errors a few times; throws only if it never
 * gets usable data (caller catches per-ticker so one failure isn't fatal).
 */
export async function fetchYahooDaily(symbol, start, end) {
  const p1 = Math.floor(start.getTime() / 1000);
  const p2 = Math.floor(end.getTime() / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?period1=${p1}&period2=${p2}&interval=1d&events=history`;
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; BeasVolDeliveryBot/1.0)' };

  let attempt = 0;
  let lastErr;
  while (attempt < 3) {
    try {
      const r = await fetch(url, { headers });
      if (r.status === 404) throw new Error('ticker not found');
      if (r.status === 429) {
        lastErr = new Error('rate limited');
        attempt++;
        await sleep(1500 * attempt);
        continue;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const result = j?.chart?.result?.[0];
      if (!result || !result.timestamp) throw new Error('no chart data');
      const ts = result.timestamp;
      const q = result.indicators?.quote?.[0] || {};
      const out = [];
      for (let i = 0; i < ts.length; i++) {
        const close = q.close?.[i];
        const volume = q.volume?.[i];
        if (close == null || volume == null) continue;
        out.push({
          date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
          close: Math.round(close * 100) / 100,
          volume: Math.round(volume),
        });
      }
      return out;
    } catch (err) {
      lastErr = err;
      attempt++;
      if (attempt < 3) await sleep(800 * attempt);
    }
  }
  throw lastErr;
}
