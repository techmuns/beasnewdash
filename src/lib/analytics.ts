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

export interface DeliveryBadge {
  label: string;
  detail: string;
  color: string;
  recent: number | null;
  older: number | null;
  diff: number | null;
  overall: number | null;
}

/**
 * Plain-English verdict on the delivery trend across the SELECTED timeframe.
 * `deliveryPct` is the windowed series (e.g. the last 2 years on the 2Y toggle)
 * and `windowLabel` names it. We split the window's non-null values into an older
 * half and a recent half, compare their averages for the trend, and take the
 * overall average. Delivery % = the share of each day's volume people actually
 * kept (took delivery of) rather than traded the same day. No jargon.
 */
export function deliveryBadge(deliveryPct: (number | null)[], windowLabel = 'recently'): DeliveryBadge {
  const vals = deliveryPct.filter((v): v is number => v != null);
  const none: DeliveryBadge = { label: 'Not enough data', detail: `Not enough delivery readings in ${windowLabel} yet.`, color: UI.grey, recent: null, older: null, diff: null, overall: null };
  if (vals.length < 4) return none;

  const mid = Math.floor(vals.length / 2);
  const older = avg(vals.slice(0, mid))!;
  const recent = avg(vals.slice(mid))!;
  const overall = avg(vals)!;
  const diff = recent - older;
  const r0 = (x: number) => Math.round(x);

  const up = diff >= 1.5;
  const down = diff <= -1.5;
  const high = overall >= 55;
  const low = overall < 38;

  let label: string;
  let color: string;
  let tail: string;
  if (high && up) {
    label = 'Buyers accumulating';
    color = UI.green;
    tail = 'real buyers are slowly accumulating';
  } else if (up) {
    label = 'More holding than before';
    color = UI.greenLighter;
    tail = 'more of the volume is being kept than before';
  } else if (low && down) {
    label = 'Mostly day-trading';
    color = UI.red;
    tail = 'most shares are traded the same day, not kept';
  } else if (down) {
    label = 'Holding is easing';
    color = UI.orange;
    tail = 'fewer are holding than before';
  } else if (high) {
    label = 'Steadily held';
    color = UI.green;
    tail = 'a steady base of investors keeping the stock';
  } else if (low) {
    label = 'Mostly day-trading';
    color = UI.goldDark;
    tail = 'most of the volume is same-day trading';
  } else {
    label = 'A mix of holders and traders';
    color = UI.goldDark;
    tail = 'a steady mix of holders and short-term traders';
  }

  const movement = up
    ? `drifted up from ${r0(older)}% to ${r0(recent)}%`
    : down
      ? `slipped from ${r0(older)}% to ${r0(recent)}%`
      : `held steady around ${r0(overall)}%`;
  const detail = `Over ${windowLabel}, delivery has ${movement} — ${tail}.`;

  return {
    label,
    detail,
    color,
    recent: Math.round(recent * 10) / 10,
    older: Math.round(older * 10) / 10,
    diff: Math.round(diff * 10) / 10,
    overall: Math.round(overall * 10) / 10,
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
