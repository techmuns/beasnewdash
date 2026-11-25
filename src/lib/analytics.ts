// Derived series & plain-English read-outs for the Volume & Delivery tab.
import type { TickerSeries } from '../types';
import { UI } from './brand';

export const TIMEFRAMES = [
  { value: '3M', label: '3M', days: 63 },
  { value: '6M', label: '6M', days: 126 },
  { value: '1Y', label: '1Y', days: 252 },
  { value: '2Y', label: '2Y', days: 504 },
] as const;
export type Timeframe = (typeof TIMEFRAMES)[number]['value'];

export const SPIKE_MULTIPLE = 2; // volume ≥ 2× the 20-day average = a "spike day"
const AVG_WINDOW = 20;

/** volume[i] ÷ average of the previous 20 non-null volumes (excl. today). */
export function spikeRatios(volume: (number | null)[]): (number | null)[] {
  return volume.map((v, i) => {
    if (v == null) return null;
    const prev: number[] = [];
    for (let j = i - 1; j >= 0 && prev.length < AVG_WINDOW; j--) {
      const x = volume[j];
      if (x != null) prev.push(x);
    }
    if (prev.length < 5) return null;
    const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
    return avg > 0 ? v / avg : null;
  });
}

export interface WindowPoint {
  date: string;
  volume: number | null;
  deliveryPct: number | null;
  close: number | null;
  spikeRatio: number | null;
}

/** Last `days` trading sessions as aligned points, with spike ratios computed
 *  over the FULL series so the window's left edge still has a correct average. */
export function buildWindow(series: TickerSeries, days: number): WindowPoint[] {
  const ratios = spikeRatios(series.volume);
  const n = series.dates.length;
  const start = Math.max(0, n - days);
  const out: WindowPoint[] = [];
  for (let i = start; i < n; i++) {
    out.push({
      date: series.dates[i],
      volume: series.volume[i] ?? null,
      deliveryPct: series.deliveryPct[i] ?? null,
      close: series.close[i] ?? null,
      spikeRatio: ratios[i] ?? null,
    });
  }
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function lastNonNull<T>(xs: (T | null)[], n: number): T[] {
  const out: T[] = [];
  for (let i = xs.length - 1; i >= 0 && out.length < n; i--) {
    if (xs[i] != null) out.push(xs[i] as T);
  }
  return out;
}

export interface DeliveryBadge {
  label: string;
  detail: string;
  color: string;
  recent: number | null;
  older: number | null;
  diff: number | null;
}

/**
 * Plain-English verdict on the recent delivery trend. Delivery % = the share of
 * each day's traded volume that was actually taken delivery of (bought to keep)
 * rather than flipped intraday. Rising, high delivery = conviction; low, flat =
 * churn. No jargon.
 */
export function deliveryBadge(deliveryPct: (number | null)[]): DeliveryBadge {
  const recentVals = lastNonNull(deliveryPct, 10);
  const olderVals = lastNonNull(deliveryPct.slice(0, Math.max(0, deliveryPct.length - 10)), 20);
  const recent = avg(recentVals);
  const older = avg(olderVals);
  const diff = recent != null && older != null ? recent - older : null;

  const r = recent ?? 0;
  const d = diff ?? 0;
  let label: string;
  let color: string;
  let detail: string;

  if (r >= 60 && d >= 2) {
    label = 'Buyers holding on';
    color = UI.green;
    detail = 'People are keeping most of what they buy, and that share is rising.';
  } else if (d >= 3) {
    label = 'More real buying';
    color = UI.greenLighter;
    detail = 'A bigger share of each day’s trading is being kept than before.';
  } else if (r < 35 && d <= 0) {
    label = 'Mostly day-trading';
    color = UI.red;
    detail = 'Delivery is low — most shares are bought and sold the same day, with few kept.';
  } else if (d <= -3) {
    label = 'Fewer are holding';
    color = UI.orange;
    detail = 'Delivery is falling — more same-day trading than a few weeks ago.';
  } else if (r >= 55) {
    label = 'Steadily held';
    color = UI.green;
    detail = 'Delivery stays high and steady — a solid base of investors keeping the stock.';
  } else {
    label = 'A mix of holders and traders';
    color = UI.goldDark;
    detail = 'Delivery is broadly steady — a normal mix of long-term buyers and short-term traders.';
  }

  return {
    label,
    detail,
    color,
    recent: recent != null ? Math.round(recent * 10) / 10 : null,
    older: older != null ? Math.round(older * 10) / 10 : null,
    diff: diff != null ? Math.round(diff * 10) / 10 : null,
  };
}

export interface WindowStats {
  latestDate: string | null;
  latestClose: number | null;
  latestVolume: number | null;
  latestDelivery: number | null;
  avgDelivery: number | null;
  avgVolume: number | null;
  spikeCount: number;
}

export function windowStats(points: WindowPoint[]): WindowStats {
  const dels = points.map((p) => p.deliveryPct).filter((v): v is number => v != null);
  const vols = points.map((p) => p.volume).filter((v): v is number => v != null);
  const spikeCount = points.filter((p) => p.spikeRatio != null && p.spikeRatio >= SPIKE_MULTIPLE).length;
  // latest point that actually has delivery (today's may still be null pre-settlement)
  let latestDelivery: number | null = null;
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].deliveryPct != null) {
      latestDelivery = points[i].deliveryPct;
      break;
    }
  }
  const last = points[points.length - 1] ?? null;
  return {
    latestDate: last?.date ?? null,
    latestClose: last?.close ?? null,
    latestVolume: last?.volume ?? null,
    latestDelivery,
    avgDelivery: avg(dels),
    avgVolume: avg(vols),
    spikeCount,
  };
}
