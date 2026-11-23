import { useState } from 'react';
import { useElementWidth, useTip, ChartFrame } from './ChartBase';
import { niceTicks, linScale, linePath } from '../../lib/chartMath';
import { withAlpha, shade } from '../../lib/brand';
import { compactShares, compactSharesAxis, pct, priceInr, dateLabel, dayAxis, monthAxis } from '../../lib/format';

export interface VDPoint {
  date: string;
  volume: number | null;
  deliveryPct: number | null;
  close: number | null;
  spikeRatio: number | null; // volume ÷ trailing 20-day average volume
}

const SPIKE_X = 2; // a "spike day" = volume ≥ 2× the 20-day average

/**
 * The centrepiece: daily traded VOLUME as bars (left axis) with DELIVERY % as an
 * overlaid line (right axis). Both axes start at zero and share three faint
 * gridlines so the two labels always line up — de-cluttered, no axis spaghetti.
 * Spike days (unusually heavy volume) glow with a gold marker.
 */
export function VolumeDelivery({
  points,
  color,
  height = 320,
}: {
  points: VDPoint[];
  color: string;
  height?: number;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const padTop = 16;
  const axisH = 22;
  const yAxisW = 44;
  const plotH = height - padTop - axisH;
  const plotLeft = yAxisW;
  const plotRight = width - yAxisW;
  const plotW = Math.max(40, plotRight - plotLeft);
  const baseY = padTop + plotH;

  const n = points.length || 1;

  // ---- shared scale: three gridlines at 0, ½, 1 ----
  const volMax = Math.max(1, ...points.map((p) => p.volume ?? 0));
  const delMax = Math.max(1, ...points.map((p) => p.deliveryPct ?? 0));
  const volTop = niceTicks(volMax, 2).niceMax;
  const delTop = Math.min(100, niceTicks(delMax, 2).niceMax);
  const yVol = linScale(0, volTop, baseY, padTop);
  const yDel = linScale(0, delTop, baseY, padTop);
  const fracs = [0, 0.5, 1];

  const slot = plotW / n;
  const barW = Math.max(0.8, Math.min(slot * 0.78, 22));
  const cx = (i: number) => plotLeft + slot * i + slot / 2;

  // delivery line split into segments across null gaps
  const segments: [number, number][][] = [];
  let seg: [number, number][] = [];
  points.forEach((p, i) => {
    if (p.deliveryPct == null) {
      if (seg.length) segments.push(seg);
      seg = [];
    } else {
      seg.push([cx(i), yDel(p.deliveryPct)]);
    }
  });
  if (seg.length) segments.push(seg);

  const xMode = n <= 70 ? 'day' : 'month';
  const xFmt = xMode === 'day' ? dayAxis : monthAxis;
  // Clean, de-cluttered x-axis: one label per month (deduped) for long windows,
  // ~7 evenly spaced days for short ones, then thinned to at most 8 labels.
  const xTickIdx = (() => {
    const idxs: number[] = [];
    if (xMode === 'month') {
      let lastM: string | null = null;
      points.forEach((p, i) => {
        const m = p.date.slice(0, 7);
        if (m !== lastM) {
          idxs.push(i);
          lastM = m;
        }
      });
    } else {
      const target = Math.min(n, 7);
      for (let k = 0; k < target; k++) idxs.push(Math.round((k * (n - 1)) / (target - 1 || 1)));
    }
    if (idxs.length > 8) {
      const stride = Math.ceil(idxs.length / 8);
      return idxs.filter((_, i) => i % stride === 0);
    }
    return idxs;
  })();
  const xTickSet = new Set(xTickIdx);

  const move = (e: React.MouseEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || !points.length) return;
    const mx = e.clientX - rect.left;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(cx(i) - mx);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    const p = points[best];
    setHoverIdx(best);
    const spike = p.spikeRatio != null && p.spikeRatio >= SPIKE_X;
    show(cx(best), padTop + 4, {
      title: dateLabel(p.date),
      color,
      rows: [
        { label: 'Volume', value: p.volume == null ? '—' : compactShares(p.volume), color },
        { label: 'Delivery', value: pct(p.deliveryPct), color: shade(color, -0.25) },
        { label: 'Close', value: priceInr(p.close) },
      ],
      note: spike ? `⚡ Volume spike — ${p.spikeRatio!.toFixed(1)}× the 20-day average` : undefined,
    });
  };

  return (
    <ChartFrame innerRef={ref} tip={tip} width={width}>
      <svg
        width={width}
        height={height}
        role="img"
        onMouseMove={move}
        onMouseLeave={() => {
          hide();
          setHoverIdx(null);
        }}
      >
        <defs>
          <filter id={`glow-${color.replace('#', '')}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* shared gridlines + dual axis labels */}
        {fracs.map((f, i) => {
          const y = baseY - f * plotH;
          return (
            <g key={i}>
              <line x1={plotLeft} x2={plotRight} y1={y} y2={y} stroke={f === 0 ? '#D8D8D8' : '#EEEEEE'} strokeWidth={1} />
              <text x={plotLeft - 6} y={y + 3} textAnchor="end" className="tnum" fontSize={9.5} fill={color}>
                {compactSharesAxis(f * volTop)}
              </text>
              <text x={plotRight + 6} y={y + 3} textAnchor="start" className="tnum" fontSize={9.5} fill={shade(color, -0.3)}>
                {Math.round(f * delTop)}%
              </text>
            </g>
          );
        })}

        {/* volume bars */}
        {points.map((p, i) => {
          if (p.volume == null) return null;
          const spike = p.spikeRatio != null && p.spikeRatio >= SPIKE_X;
          const hov = hoverIdx === i;
          const h = Math.max(0.6, baseY - yVol(p.volume));
          const fill = spike ? '#EFAE0E' : withAlpha(color, hov ? 0.95 : 0.5);
          return (
            <rect
              key={`b-${i}`}
              className="anim-bar-v"
              style={{ animationDelay: `${Math.min(i, 60) * 6}ms` }}
              x={cx(i) - barW / 2}
              y={yVol(p.volume)}
              width={barW}
              height={h}
              rx={barW > 3 ? 1.5 : 0}
              fill={fill}
            />
          );
        })}

        {/* spike markers (gold dots with a soft glow) */}
        {points.map((p, i) =>
          p.spikeRatio != null && p.spikeRatio >= SPIKE_X && p.volume != null ? (
            <circle
              key={`s-${i}`}
              cx={cx(i)}
              cy={yVol(p.volume) - 4}
              r={2.6}
              fill="#EFAE0E"
              filter={`url(#glow-${color.replace('#', '')})`}
            />
          ) : null
        )}

        {/* delivery % line (right axis) */}
        {segments.map((s, i) =>
          s.length > 1 ? (
            <path
              key={`seg-${i}`}
              d={linePath(s)}
              fill="none"
              stroke={shade(color, -0.28)}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null
        )}

        {/* hover guide + markers */}
        {hoverIdx != null && (
          <>
            <line x1={cx(hoverIdx)} x2={cx(hoverIdx)} y1={padTop} y2={baseY} stroke={color} strokeWidth={1} strokeDasharray="3 3" opacity={0.4} />
            {points[hoverIdx].deliveryPct != null && (
              <circle cx={cx(hoverIdx)} cy={yDel(points[hoverIdx].deliveryPct!)} r={4} fill="#fff" stroke={shade(color, -0.28)} strokeWidth={2} />
            )}
          </>
        )}

        {/* x labels */}
        {points.map((p, i) =>
          xTickSet.has(i) ? (
            <text key={`x-${i}`} x={cx(i)} y={height - 6} textAnchor="middle" fontSize={9.5} fill="#909090">
              {xFmt(p.date)}
            </text>
          ) : null
        )}
      </svg>
    </ChartFrame>
  );
}
