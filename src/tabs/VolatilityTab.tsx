import { useMemo } from 'react';
import { Thermometer, Activity, Gauge as GaugeIcon, TrendingUp } from 'lucide-react';
import type { AppData } from '../types';
import { COMPANIES, COMPANY_BY_KEY, companyColor, UI } from '../lib/brand';
import { Card, CardHeader, PageHeader, Badge } from '../components/ui/Card';
import { Gauge } from '../components/charts/Gauge';
import { HBars, type HBarDatum } from '../components/charts/Bars';
import { Sparkline, type SparkPoint } from '../components/charts/Sparkline';
import { computeVolatility, vixInfo, type VolResult } from '../lib/volatility';
import { dateLabel } from '../lib/format';

// green(0) → gold(50) → red(100): a meter's colour by how nervous it is.
function gyr(t: number): string {
  const c = Math.max(0, Math.min(1, t / 100));
  const stops: [number, [number, number, number]][] = [
    [0, [0, 151, 61]],
    [0.5, [239, 174, 14]],
    [1, [217, 23, 1]],
  ];
  let a = stops[0];
  let b = stops[2];
  for (let i = 0; i < 2; i++) if (c >= stops[i][0] && c <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
  const f = (c - a[0]) / (b[0] - a[0] || 1);
  const ch = [0, 1, 2].map((k) => Math.round(a[1][k] + (b[1][k] - a[1][k]) * f));
  return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
}

export default function VolatilityTab({ data, company, compareAll }: { data: AppData; company: string; compareAll: boolean }) {
  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={Thermometer}
        title="Volatility"
        subtitle="How jumpy is the stock — and is the movement backed by real conviction or just nervous churn? A calm-to-nervous read, in plain terms."
        accent={compareAll ? UI.green : companyColor(company)}
      />
      {compareAll ? <CompareAll data={data} /> : <Single data={data} company={company} />}
    </div>
  );
}

function Single({ data, company }: { data: AppData; company: string }) {
  const color = companyColor(company);
  const meta = COMPANY_BY_KEY[company];
  const vol = useMemo(() => computeVolatility(data.history.tickers[company]), [data, company]);
  const vix = useMemo(() => vixInfo(data.vix?.close ?? []), [data.vix]);
  const vixSpark: SparkPoint[] = useMemo(() => {
    if (!data.vix) return [];
    const n = data.vix.dates.length;
    const s = Math.max(0, n - 126);
    return data.vix.dates.slice(s).map((d, i) => ({ label: dateLabel(d), value: data.vix!.close[s + i] })).filter((p) => p.value != null) as SparkPoint[];
  }, [data.vix]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* gauge + read + meters */}
      <Card className="lg:col-span-2">
        <CardHeader
          icon={GaugeIcon}
          accent={color}
          title={
            <span className="flex items-center gap-2">
              {meta?.name} — nervousness meter
              <Badge color={vol.color} soft={false}>
                {vol.band}
              </Badge>
            </span>
          }
          subtitle="0 = dead calm · 100 = very nervous"
        />
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
          <Gauge value={vol.score} label={vol.band} color={vol.color} />
          <div>
            <p className="text-[13.5px] font-semibold leading-snug" style={{ color: vol.color }}>
              {vol.read}
            </p>
            <div className="mt-3 flex flex-col gap-2.5">
              {vol.ingredients.map((ing) => (
                <Meter key={ing.key} label={ing.label} value={ing.value} detail={ing.detail} />
              ))}
            </div>
          </div>
        </div>
        <p className="mt-3 border-t border-dashed border-black/10 pt-2.5 text-[11.5px] leading-snug text-fdc-grey">
          Big swings with <span className="font-semibold" style={{ color: UI.green }}>high delivery</span> = moving with conviction (healthier).
          Big swings with <span className="font-semibold" style={{ color: UI.red }}>volume spikes + low delivery</span> = truly nervous.
        </p>
      </Card>

      {/* India VIX market mood */}
      <Card>
        <CardHeader icon={Activity} accent={vix.color} title="Market mood (India VIX)" subtitle="The whole market’s nervousness, for context" />
        <div className="flex items-end gap-2">
          <span className="tnum text-[34px] font-extrabold leading-none" style={{ color: vix.color }}>
            {vix.latest ?? '—'}
          </span>
          <Badge color={vix.color} soft={false} className="mb-1.5">
            {vix.band}
          </Badge>
        </div>
        {vixSpark.length > 1 && (
          <div className="mt-2">
            <Sparkline points={vixSpark} color={vix.color} height={48} unit="India VIX" format={(n) => n.toFixed(1)} />
          </div>
        )}
        <p className="mt-2 text-[11.5px] leading-snug text-fdc-grey">
          India VIX is the <span className="font-semibold">whole market’s</span> nervousness — not {meta?.short}’s own. Higher = the market expects bigger swings.
        </p>
      </Card>
    </div>
  );
}

function Meter({ label, value, detail }: { label: string; value: number; detail: string }) {
  const c = gyr(value);
  return (
    <div>
      <div className="flex items-center justify-between text-[12px]">
        <span className="font-semibold text-fdc-slate">{label}</span>
        <span className="tnum font-bold" style={{ color: c }}>
          {value}
        </span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-black/[0.06]">
        <div className="h-full rounded-full transition-all" style={{ width: `${value}%`, background: c }} />
      </div>
      <div className="mt-0.5 text-[10.5px] leading-tight text-fdc-grey">{detail}</div>
    </div>
  );
}

function CompareAll({ data }: { data: AppData }) {
  const vols = useMemo(() => {
    const m: Record<string, VolResult> = {};
    for (const c of COMPANIES) m[c.key] = computeVolatility(data.history.tickers[c.key]);
    return m;
  }, [data]);
  const bars: HBarDatum[] = COMPANIES.map((c) => ({
    key: c.key,
    label: c.short,
    sublabel: c.sector,
    value: vols[c.key].score,
    color: c.color,
    valueLabel: `${vols[c.key].score} · ${vols[c.key].band}`,
    note: vols[c.key].read,
  })).sort((a, b) => a.value - b.value);
  const vix = vixInfo(data.vix?.close ?? []);

  return (
    <Card>
      <CardHeader icon={TrendingUp} title="Calmest → most nervous" subtitle="All five ranked by their nervousness score" right={<Badge color={vix.color} soft>India VIX {vix.latest ?? '—'} · {vix.band}</Badge>} />
      <HBars data={bars} format={(n) => `${n}`} labelWidth={92} barSize={26} maxValue={100} axisTicks={5} />
      <p className="mt-2 text-[11.5px] leading-snug text-fdc-grey">
        Lower = calmer. The score blends daily swing size, volume spikes and how much of the volume is actually kept (delivery). Hover a bar for the one-line read.
      </p>
    </Card>
  );
}
