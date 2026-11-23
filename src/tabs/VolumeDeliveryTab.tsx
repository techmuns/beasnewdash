import { useMemo, useState } from 'react';
import { BarChart3, Sparkles, TrendingUp, Building2 } from 'lucide-react';
import type { AppData } from '../types';
import { COMPANIES, COMPANY_BY_KEY, companyColor, withAlpha, shade } from '../lib/brand';
import { Card, CardHeader, PageHeader, Badge } from '../components/ui/Card';
import { Segmented } from '../components/ui/Controls';
import { Legend } from '../components/charts/ChartBase';
import { VolumeDelivery } from '../components/charts/VolumeDelivery';
import { Sparkline, type SparkPoint } from '../components/charts/Sparkline';
import { FundamentalsStrip } from '../components/FundamentalsStrip';
import {
  TIMEFRAMES,
  type Timeframe,
  buildWindow,
  deliveryBadge,
  windowStats,
} from '../lib/analytics';
import { compactShares, pct, priceInr, dateLabel } from '../lib/format';

const TF_OPTS = TIMEFRAMES.map((t) => ({ value: t.value, label: t.label }));

export default function VolumeDeliveryTab({
  data,
  company,
  compareAll,
}: {
  data: AppData;
  company: string;
  compareAll: boolean;
}) {
  const [tf, setTf] = useState<Timeframe>('6M');
  const days = TIMEFRAMES.find((t) => t.value === tf)!.days;

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={BarChart3}
        title="Volume & Delivery"
        subtitle={
          compareAll
            ? 'How much of each company’s traded volume is actually bought to keep — the five side by side.'
            : 'Every day, shares change hands. “Delivery” is the slice of that volume people actually kept, instead of flipping the same day — a read on real conviction.'
        }
        accent={compareAll ? '#00973D' : companyColor(company)}
        right={<Segmented value={tf} options={TF_OPTS} onChange={(v) => setTf(v as Timeframe)} accent={companyColor(company)} />}
      />

      {compareAll ? (
        <CompareAll data={data} days={days} tf={tf} />
      ) : (
        <SingleCompany data={data} company={company} days={days} tf={tf} />
      )}
    </div>
  );
}

/* ---------------- single-company deep dive ---------------- */
function SingleCompany({ data, company, days, tf }: { data: AppData; company: string; days: number; tf: Timeframe }) {
  const series = data.history.tickers[company];
  const color = companyColor(company);
  const meta = COMPANY_BY_KEY[company];

  const points = useMemo(() => buildWindow(series, days), [series, days]);
  const badge = useMemo(() => deliveryBadge(series.deliveryPct), [series]);
  const stats = useMemo(() => windowStats(points), [points]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* main combo chart */}
      <Card className="lg:col-span-2">
        <CardHeader
          icon={BarChart3}
          accent={color}
          title={
            <span className="flex items-center gap-2">
              {meta?.name}
              <Badge color={color} soft>
                {meta?.sector}
              </Badge>
            </span>
          }
          subtitle="Daily traded volume (bars) and the % delivered (line)"
          right={
            <Legend
              items={[
                { label: 'Volume', color: withAlpha(color, 0.55), shape: 'bar' },
                { label: 'Delivery %', color: shade(color, -0.28), shape: 'line' },
                { label: 'Spike day', color: '#EFAE0E', shape: 'dot' },
              ]}
            />
          }
        />
        <VolumeDelivery points={points} color={color} />
        <p className="mt-2 text-[11.5px] leading-snug text-fdc-grey">
          Each bar is one day’s traded volume (left axis). The line is the share of that volume actually delivered —
          bought to keep (right axis). <span className="font-semibold text-fdc-gold-dark">Gold dots</span> mark spike
          days when volume ran 2×+ its 20-day normal.
        </p>
      </Card>

      {/* side panel */}
      <div className="flex flex-col gap-4">
        {/* plain-English delivery verdict */}
        <Card>
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: `${badge.color}1A`, color: badge.color }}>
              <TrendingUp size={15} strokeWidth={2.4} />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-fdc-grey">Right now</span>
          </div>
          <div className="mt-2 text-[17px] font-extrabold leading-tight" style={{ color: badge.color }}>
            {badge.label}
          </div>
          <p className="mt-1.5 text-[12.5px] leading-snug text-fdc-slate">{badge.detail}</p>
          {badge.recent != null && (
            <div className="mt-3 flex items-center gap-2 border-t border-dashed border-black/10 pt-2.5 text-[11.5px]">
              <span className="text-fdc-grey">Delivery</span>
              <span className="tnum font-bold" style={{ color: badge.color }}>
                {pct(badge.recent, 0)}
              </span>
              <span className="text-fdc-grey">now vs</span>
              <span className="tnum font-semibold text-fdc-slate">{pct(badge.older, 0)}</span>
              <span className="text-fdc-grey">before</span>
            </div>
          )}
        </Card>

        {/* compact window read-out (not a KPI wall — 3 plain facts) */}
        <Card pad={false}>
          <div className="grid grid-cols-3 divide-x divide-black/[0.06]">
            <Fact label="Last close" value={priceInr(stats.latestClose)} />
            <Fact label="Last volume" value={compactShares(stats.latestVolume)} />
            <Fact label={`Spikes · ${tf}`} value={String(stats.spikeCount)} accent="#EFAE0E" />
          </div>
        </Card>

        {/* business quality */}
        <Card>
          <CardHeader
            icon={Building2}
            accent={color}
            title="Is the business any good?"
            subtitle="Conviction means more when the company is growing"
          />
          <FundamentalsStrip f={data.fundamentals?.tickers[company]} />
        </Card>
      </div>
    </div>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="px-3 py-3 text-center">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-fdc-grey">{label}</div>
      <div className="tnum mt-1 text-[15px] font-extrabold" style={{ color: accent ?? '#161616' }}>
        {value}
      </div>
    </div>
  );
}

/* ---------------- compare-all small multiples ---------------- */
function CompareAll({ data, days, tf }: { data: AppData; days: number; tf: Timeframe }) {
  const [metric, setMetric] = useState<'delivery' | 'volume'>('delivery');

  return (
    <Card>
      <CardHeader
        icon={Sparkles}
        title="All five, side by side"
        subtitle={
          metric === 'delivery'
            ? 'Delivery % trend — where conviction is building vs fading'
            : 'Traded volume trend — where activity is picking up'
        }
        right={
          <Segmented
            value={metric}
            size="sm"
            options={[
              { value: 'delivery', label: 'Delivery %' },
              { value: 'volume', label: 'Volume' },
            ]}
            onChange={(v) => setMetric(v as 'delivery' | 'volume')}
          />
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {COMPANIES.map((c) => {
          const series = data.history.tickers[c.key];
          const points = buildWindow(series, days);
          const spark: SparkPoint[] = points
            .map((p) => ({ label: dateLabel(p.date), value: metric === 'delivery' ? p.deliveryPct : p.volume }))
            .filter((p): p is SparkPoint => p.value != null);
          const latest = spark.length ? spark[spark.length - 1].value : null;
          const first = spark.length ? spark[0].value : null;
          const up = latest != null && first != null ? latest >= first : true;
          return (
            <div key={c.key} className="rounded-xl border border-black/[0.06] bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[13px] font-bold text-fdc-ink">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                  {c.short}
                </span>
                <span className="tnum text-[13px] font-extrabold" style={{ color: c.color }}>
                  {metric === 'delivery' ? pct(latest, 0) : compactShares(latest)}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-fdc-grey">
                <span>{c.sector}</span>
                <span style={{ color: up ? '#00973D' : '#D91701' }}>· {up ? '▲ up' : '▼ down'} over {tf}</span>
              </div>
              <div className="mt-2">
                <Sparkline
                  points={spark}
                  color={c.color}
                  height={52}
                  unit={metric === 'delivery' ? 'Delivery' : 'Volume'}
                  format={(n) => (metric === 'delivery' ? pct(n, 1) : compactShares(n))}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11.5px] leading-snug text-fdc-grey">
        Each mini-chart keeps the company’s own colour. {metric === 'delivery' ? 'Higher, rising lines = more of the volume is being kept, not flipped.' : 'Rising lines = more shares changing hands.'} Hover any line for the exact day.
      </p>
    </Card>
  );
}
