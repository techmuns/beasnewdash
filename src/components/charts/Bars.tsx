import { useElementWidth, useTip, ChartFrame, type TipRow } from './ChartBase';
import { niceTicks, linScale } from '../../lib/chartMath';

export interface HBarDatum {
  key: string;
  label: string;
  value: number;
  color: string;
  valueLabel?: string;
  sublabel?: string;
  note?: string;
  tipRows?: TipRow[];
}

interface Props {
  data: HBarDatum[];
  format: (n: number) => string;
  barSize?: number;
  labelWidth?: number;
  maxValue?: number;
  axisTicks?: number;
  showAxis?: boolean;
}

/** Horizontal ranked bars with a coloured-header hover tooltip. */
export function HBars({ data, format, barSize = 26, labelWidth = 110, maxValue, axisTicks = 3, showAxis = true }: Props) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();

  const rowGap = 14;
  const rowH = barSize + rowGap;
  const padTop = 6;
  const axisH = showAxis ? 24 : 6;
  const chartH = data.length * rowH + padTop + axisH;

  const plotLeft = labelWidth + 10;
  const plotRight = width - 14;
  const plotW = Math.max(40, plotRight - plotLeft);

  const rawMax = maxValue ?? Math.max(1, ...data.map((d) => d.value));
  const { ticks, niceMax } = niceTicks(rawMax, axisTicks);
  const x = linScale(0, niceMax, plotLeft, plotLeft + plotW);

  const moveTip = (e: React.MouseEvent, d: HBarDatum, cy: number) => {
    const rect = ref.current?.getBoundingClientRect();
    const px = rect ? e.clientX - rect.left : plotLeft;
    show(px, cy, {
      title: d.label,
      color: d.color,
      rows: d.tipRows ?? [{ label: d.sublabel ?? 'Value', value: d.valueLabel ?? format(d.value) }],
      note: d.note,
    });
  };

  return (
    <ChartFrame innerRef={ref} tip={tip} width={width}>
      <svg width={width} height={chartH} role="img" className="overflow-visible">
        {showAxis &&
          ticks.map((t, i) => (
            <g key={i}>
              <line x1={x(t)} x2={x(t)} y1={padTop} y2={padTop + data.length * rowH} stroke={i === 0 ? '#CECECE' : '#ECECEC'} strokeWidth={1} />
              <text x={x(t)} y={padTop + data.length * rowH + 15} textAnchor="middle" className="tnum" fontSize={10} fill="#909090">
                {format(t)}
              </text>
            </g>
          ))}

        {data.map((d, i) => {
          const y = padTop + i * rowH;
          const cy = y + barSize / 2;
          const barW = Math.max(2, x(d.value) - plotLeft);
          const valueText = d.valueLabel ?? format(d.value);
          const insideLabel = barW > 52;
          return (
            <g key={d.key} onMouseMove={(e) => moveTip(e, d, cy)} onMouseLeave={hide}>
              <text x={0} y={cy - 1} fontSize={12} fill="#343434" fontWeight={600}>
                {d.label}
              </text>
              {d.sublabel && (
                <text x={0} y={cy + 12} fontSize={9.5} fill="#909090">
                  {d.sublabel}
                </text>
              )}
              <rect x={plotLeft} y={y} width={plotW} height={barSize} rx={5} fill="#F0F2F1" />
              <rect
                className="anim-bar-h"
                style={{ animationDelay: `${i * 60}ms` }}
                x={plotLeft}
                y={y}
                width={barW}
                height={barSize}
                rx={5}
                fill={d.color}
              />
              <text
                x={insideLabel ? plotLeft + barW - 8 : plotLeft + barW + 6}
                y={cy + 4}
                textAnchor={insideLabel ? 'end' : 'start'}
                className="tnum"
                fontSize={11.5}
                fontWeight={700}
                fill={insideLabel ? '#fff' : '#343434'}
              >
                {valueText}
              </text>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
}
