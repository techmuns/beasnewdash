import { useElementWidth } from './ChartBase';
import { arcPath } from '../../lib/chartMath';

const ZONES = [
  { from: 0, to: 30, color: '#00973D' },
  { from: 30, to: 50, color: '#00A65B' },
  { from: 50, to: 70, color: '#EFAE0E' },
  { from: 70, to: 100, color: '#D91701' },
];

/** A calm→nervous half-circle gauge: coloured zone ring + a needle at `value`. */
export function Gauge({
  value,
  label,
  color,
  height = 150,
}: {
  value: number; // 0–100
  label: string;
  color: string;
  height?: number;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>(260);
  const cx = width / 2;
  const cy = height - 14;
  const rOuter = Math.min(width / 2 - 8, height - 24);
  const thick = Math.max(12, rOuter * 0.22);
  const rInner = rOuter - thick;
  const ang = (s: number) => Math.PI + (Math.max(0, Math.min(100, s)) / 100) * Math.PI;

  const needleA = ang(value);
  const nr = rInner - 6;
  const nx = cx + nr * Math.cos(needleA);
  const ny = cy + nr * Math.sin(needleA);

  return (
    <div ref={ref} className="relative w-full min-w-0">
      <svg width={width} height={height} role="img">
        {ZONES.map((z, i) => (
          <path key={i} d={arcPath(cx, cy, rOuter, rInner, ang(z.from), ang(z.to))} fill={z.color} opacity={0.9} />
        ))}
        {/* end labels */}
        <text x={cx - rOuter + thick / 2} y={cy + 16} textAnchor="middle" fontSize={9.5} fill="#909090">
          Calm
        </text>
        <text x={cx + rOuter - thick / 2} y={cy + 16} textAnchor="middle" fontSize={9.5} fill="#909090">
          Nervous
        </text>
        {/* needle */}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth={3} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={6} fill={color} />
        {/* value + band */}
        <text x={cx} y={cy - rOuter * 0.42} textAnchor="middle" className="tnum" fontSize={30} fontWeight={800} fill={color}>
          {Math.round(value)}
        </text>
        <text x={cx} y={cy - rOuter * 0.42 + 18} textAnchor="middle" fontSize={12} fontWeight={700} fill={color}>
          {label}
        </text>
      </svg>
    </div>
  );
}
