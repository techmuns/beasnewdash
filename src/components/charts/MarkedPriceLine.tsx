import { useState } from 'react';
import { useElementWidth, useTip, ChartFrame } from './ChartBase';
import { linScale, linePath, areaPath } from '../../lib/chartMath';
import { priceInr, dateLabel, monthAxis } from '../../lib/format';

export interface PricePoint {
  date: string;
  close: number | null;
}
export interface Marker {
  date: string;
  color: string;
  label: string;
  detail?: string;
}

/** A compact price line with vertical markers (results, policy events, deals).
 *  Markers snap to the nearest trading day inside the window. */
export function MarkedPriceLine({
  points,
  markers,
  color,
  height = 230,
}: {
  points: PricePoint[];
  markers: Marker[];
  color: string;
  height?: number;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const padTop = 18;
  const axisH = 22;
  const yAxisW = 46;
  const plotH = height - padTop - axisH;
  const plotLeft = yAxisW;
  const plotRight = width - 12;
  const plotW = Math.max(40, plotRight - plotLeft);
  const baseY = padTop + plotH;

  const vals = points.map((p) => p.close).filter((v): v is number => v != null);
  const hi = vals.length ? Math.max(...vals) : 1;
  const lo = vals.length ? Math.min(...vals) : 0;
  const pad = (hi - lo) * 0.12 || 1;
  const yscale = linScale(lo - pad, hi + pad, baseY, padTop);

  const n = points.length || 1;
  const xAt = (i: number) => (n === 1 ? plotLeft + plotW / 2 : plotLeft + (i / (n - 1)) * plotW);
  const pts: [number, number][] = points
    .map((p, i) => (p.close == null ? null : ([xAt(i), yscale(p.close)] as [number, number])))
    .filter((p): p is [number, number] => p != null);

  // snap each marker to the first trading day >= its date (inside the window)
  const placed = markers
    .map((m) => {
      let idx = points.findIndex((p) => p.date >= m.date);
      if (idx < 0) return null;
      return { ...m, idx, x: xAt(idx), close: points[idx].close };
    })
    .filter((m): m is Marker & { idx: number; x: number; close: number | null } => m != null);

  const gridTicks = [lo, (lo + hi) / 2, hi];

  const onMove = (e: React.MouseEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    let best = 0;
    let bd = Infinity;
    points.forEach((_, i) => {
      const d = Math.abs(xAt(i) - mx);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    const p = points[best];
    if (p.close == null) return;
    setHoverIdx(best);
    show(xAt(best), yscale(p.close), { title: dateLabel(p.date), color, rows: [{ label: 'Close', value: priceInr(p.close) }] });
  };

  const labelEvery = Math.max(1, Math.ceil(n / 6));

  return (
    <ChartFrame innerRef={ref} tip={tip} width={width}>
      <svg width={width} height={height} role="img" onMouseMove={onMove} onMouseLeave={() => { hide(); setHoverIdx(null); }}>
        <defs>
          <linearGradient id={`mp-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.2} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {gridTicks.map((t, i) => (
          <g key={i}>
            <line x1={plotLeft} x2={plotRight} y1={yscale(t)} y2={yscale(t)} stroke="#EEEEEE" strokeWidth={1} />
            <text x={plotLeft - 6} y={yscale(t) + 3} textAnchor="end" className="tnum" fontSize={9.5} fill="#909090">
              {priceInr(t)}
            </text>
          </g>
        ))}

        {/* marker verticals (behind the line) */}
        {placed.map((m, i) => (
          <line key={`mv-${i}`} x1={m.x} x2={m.x} y1={padTop} y2={baseY} stroke={m.color} strokeWidth={1.5} strokeDasharray="2 3" opacity={0.5} />
        ))}

        {pts.length > 1 && <path d={areaPath(pts, baseY)} fill={`url(#mp-${color.replace('#', '')})`} />}
        {pts.length > 1 && <path d={linePath(pts)} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />}

        {/* hover price marker */}
        {hoverIdx != null && points[hoverIdx].close != null && (
          <circle cx={xAt(hoverIdx)} cy={yscale(points[hoverIdx].close!)} r={4} fill="#fff" stroke={color} strokeWidth={2} />
        )}

        {/* marker flags on top (hoverable) */}
        {placed.map((m, i) => (
          <g
            key={`mf-${i}`}
            style={{ cursor: 'pointer' }}
            onMouseEnter={(e) => {
              const rect = ref.current?.getBoundingClientRect();
              show(rect ? e.clientX - rect.left : m.x, padTop + 2, {
                title: m.label,
                color: m.color,
                rows: [
                  ...(m.close != null ? [{ label: 'Close', value: priceInr(m.close) }] : []),
                  { label: 'Date', value: dateLabel(points[m.idx].date) },
                ],
                note: m.detail,
              });
            }}
          >
            <rect x={m.x - 7} y={padTop - 12} width={14} height={16} fill="transparent" />
            <circle cx={m.x} cy={padTop - 3} r={4} fill={m.color} stroke="#fff" strokeWidth={1.5} />
          </g>
        ))}

        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <text key={`x-${i}`} x={xAt(i)} y={height - 6} textAnchor="middle" fontSize={9.5} fill="#909090">
              {monthAxis(p.date)}
            </text>
          ) : null
        )}
      </svg>
    </ChartFrame>
  );
}
