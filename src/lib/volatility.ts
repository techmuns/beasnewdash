// A simple, plain-English "Calm → Nervous" score (0–100) per company, computed
// client-side from history.json. It blends three ingredients, each normalised to
// 0–100 then averaged:
//   1. Price swing size   — how big the daily moves are (realised volatility)
//   2. Volume agitation   — how often/large recent volume spikes are
//   3. Weak hands         — low delivery % (people flipping, not committing)
// Key idea surfaced in the UI: big swings + HIGH delivery = "moving with
// conviction" (healthier); big swings + volume spikes + LOW delivery = "truly
// nervous". Nothing here needs a secret.
import type { TickerSeries } from '../types';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const pctRange = (v: number, lo: number, hi: number) => clamp01((v - lo) / (hi - lo)) * 100;

function dailyReturns(close: (number | null)[], n: number): number[] {
  const out: number[] = [];
  for (let i = close.length - 1; i > 0 && out.length < n; i--) {
    const a = close[i];
    const b = close[i - 1];
    if (a != null && b != null && b !== 0) out.push((a - b) / b);
  }
  return out;
}
function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v);
}
function lastNonNull(xs: (number | null)[], n: number): number[] {
  const out: number[] = [];
  for (let i = xs.length - 1; i >= 0 && out.length < n; i--) if (xs[i] != null) out.push(xs[i] as number);
  return out;
}

export interface VolIngredient {
  key: 'swing' | 'agitation' | 'weak';
  label: string;
  value: number; // 0–100 (higher = more nervous)
  detail: string; // plain-English raw figure
}
export interface VolResult {
  score: number; // 0–100
  band: 'Calm' | 'Steady' | 'Jumpy' | 'Nervous';
  color: string;
  read: string; // one-line plain-English verdict
  ingredients: VolIngredient[];
  swingPct: number; // raw daily swing, %
  agitationX: number; // avg spike size on busy days, ×
  deliveryPct: number; // recent delivery %
}

const BAND_COLOR = { Calm: '#00973D', Steady: '#00A65B', Jumpy: '#EFAE0E', Nervous: '#D91701' } as const;

export function computeVolatility(series: TickerSeries): VolResult {
  // 1. Price swing — std-dev of the last ~20 daily returns, as a %.
  const rets = dailyReturns(series.close, 20);
  const swingPct = stdev(rets) * 100; // e.g. 1.8 means ±1.8% typical daily move
  const swing = pctRange(swingPct, 1.0, 4.0); // 1%/day calm → 4%/day nervous

  // 2. Volume agitation — average "how many × normal" on the busier recent days.
  const vols = series.volume;
  const ratios: number[] = [];
  for (let i = vols.length - 1; i >= 0 && ratios.length < 20; i--) {
    const v = vols[i];
    if (v == null) continue;
    const prev: number[] = [];
    for (let j = i - 1; j >= 0 && prev.length < 20; j--) if (vols[j] != null) prev.push(vols[j] as number);
    if (prev.length < 5) continue;
    const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
    if (avg > 0) ratios.push(Math.min(v / avg, 5));
  }
  const busy = ratios.filter((r) => r >= 1).sort((a, b) => b - a).slice(0, 8);
  const agitationX = busy.length ? busy.reduce((a, b) => a + b, 0) / busy.length : 1;
  const agitation = pctRange(agitationX, 1.2, 3.0); // 1.2× calm → 3× nervous

  // 3. Weak hands — low recent delivery % (flipping, not keeping).
  const delRecent = lastNonNull(series.deliveryPct, 10);
  const deliveryPct = delRecent.length ? delRecent.reduce((a, b) => a + b, 0) / delRecent.length : 50;
  const weak = 100 - pctRange(deliveryPct, 30, 72); // high delivery = calm hands

  const score = Math.round((swing + agitation + weak) / 3);
  const band: VolResult['band'] = score < 30 ? 'Calm' : score < 50 ? 'Steady' : score < 70 ? 'Jumpy' : 'Nervous';

  return {
    score,
    band,
    color: BAND_COLOR[band],
    read: readLine(swing, agitation, weak, deliveryPct, swingPct),
    swingPct: Math.round(swingPct * 10) / 10,
    agitationX: Math.round(agitationX * 10) / 10,
    deliveryPct: Math.round(deliveryPct),
    ingredients: [
      { key: 'swing', label: 'Price swing', value: Math.round(swing), detail: `±${(Math.round(swingPct * 10) / 10).toFixed(1)}% on a typical day` },
      { key: 'agitation', label: 'Volume buzz', value: Math.round(agitation), detail: `busy days ran ${(Math.round(agitationX * 10) / 10).toFixed(1)}× normal` },
      { key: 'weak', label: 'Day-trading', value: Math.round(weak), detail: `${Math.round(deliveryPct)}% delivery (kept, not flipped)` },
    ],
  };
}

// The conviction insight in one sentence.
function readLine(swing: number, agitation: number, weak: number, delivery: number, swingPct: number): string {
  const jumpy = swing >= 55;
  const churny = weak >= 55 || agitation >= 60;
  const held = weak < 40;
  if (jumpy && held) return `Jumpy (±${swingPct.toFixed(1)}%/day), but people are keeping the shares — a healthy kind of busy.`;
  if (jumpy && churny) return `Nervous — big swings with lots of day-trading and little kept (${Math.round(delivery)}% delivery).`;
  if (!jumpy && !churny) return `Calm — small, steady moves, and people keep most of what they trade.`;
  if (churny) return `A bit restless — not much is kept, so more day-trading than holding.`;
  return `Moderate — some movement, but nothing alarming.`;
}

export interface VixInfo {
  latest: number | null;
  band: 'Low' | 'Normal' | 'Elevated' | 'High';
  color: string;
  note: string;
}
export function vixInfo(close: (number | null)[]): VixInfo {
  const latest = [...close].reverse().find((v) => v != null) ?? null;
  const v = latest ?? 0;
  const band: VixInfo['band'] = v < 13 ? 'Low' : v < 18 ? 'Normal' : v < 25 ? 'Elevated' : 'High';
  const color = v < 13 ? '#00973D' : v < 18 ? '#00A65B' : v < 25 ? '#EFAE0E' : '#D91701';
  return {
    latest: latest != null ? Math.round(latest * 10) / 10 : null,
    band,
    color,
    note: `India VIX is the whole market’s nervousness — not this stock’s. ${band} right now.`,
  };
}
