import { useMemo, useState } from 'react';
import {
  CalendarClock,
  TrendingUp,
  TrendingDown,
  Megaphone,
  Trophy,
  ArrowRight,
  Landmark,
  MessageSquareText,
} from 'lucide-react';
import type { AppData, ResultRow, BrokerCall } from '../types';
import { COMPANIES, COMPANY_BY_KEY, companyColor, UI, withAlpha } from '../lib/brand';
import { Card, CardHeader, PageHeader, Badge } from '../components/ui/Card';
import { Segmented } from '../components/ui/Controls';
import { Legend } from '../components/charts/ChartBase';
import { MarkedPriceLine, type Marker, type PricePoint } from '../components/charts/MarkedPriceLine';
import { HBars, type HBarDatum } from '../components/charts/Bars';
import SectorsView from './SectorsView';
import { pct, priceInr, dateLabel, num } from '../lib/format';

const TAG_COLOR: Record<string, string> = { Strong: UI.green, Solid: UI.greenLighter, Mixed: UI.goldDark, Weak: UI.red };
const EVENT_COLOR: Record<string, string> = { RBI: UI.blue, FED: UI.purple, GLOBAL: UI.grey };

export default function EventReactionsTab({ data, company }: { data: AppData; company: string }) {
  const [mode, setMode] = useState<'company' | 'sector'>('company');
  const color = companyColor(company);
  const meta = COMPANY_BY_KEY[company];
  const rows = (data.results?.tickers[company] ?? []).slice(0, 5);

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={CalendarClock}
        title="Event Reactions"
        subtitle={
          mode === 'company'
            ? 'Every quarter a company reports results. Did a good quarter make the stock jump — and did real buyers show up?'
            : 'Which whole sector is the twitchiest when results or rate decisions land? A fair comparison, using a few liquid peers per sector.'
        }
        accent={mode === 'sector' ? UI.green : color}
        right={
          <Segmented
            value={mode}
            options={[{ value: 'company', label: 'By company' }, { value: 'sector', label: 'By sector' }]}
            onChange={(v) => setMode(v as 'company' | 'sector')}
            accent={mode === 'sector' ? UI.green : color}
          />
        }
      />

      {mode === 'sector' ? (
        <SectorsView data={data} />
      ) : (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* hero: results & reactions */}
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader
              icon={CalendarClock}
              accent={color}
              title={
                <span className="flex items-center gap-2">
                  {meta?.name} — results & the market’s reaction
                  <Badge color={color} soft>
                    {meta?.sector}
                  </Badge>
                </span>
              }
              subtitle="Each quarter: was it good, and how did the stock react the next trading day?"
            />
            {rows.length ? (
              <div className="flex flex-col gap-2.5">
                {rows.map((r) => (
                  <QuarterRow key={r.quarter} r={r} />
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-[13px] text-fdc-grey">No quarterly results on record yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader
              icon={Landmark}
              accent={color}
              title="Results & policy days on the price"
              subtitle="Context: result dates and RBI / US-Fed decisions on the last 12 months of price"
              right={
                <Legend
                  items={[
                    { label: 'Result', color, shape: 'dot' },
                    { label: 'RBI', color: UI.blue, shape: 'dot' },
                    { label: 'US Fed', color: UI.purple, shape: 'dot' },
                  ]}
                />
              }
            />
            <PriceWithEvents data={data} company={company} rows={data.results?.tickers[company] ?? []} />
          </Card>
        </div>

        {/* right rail */}
        <div className="flex flex-col gap-4">
          <BrokerPanel data={data} company={company} />
          <Card>
            <CardHeader icon={Trophy} accent={UI.goldDark} title="Who reacts most to results?" subtitle="Average price swing on result day, all 5" />
            <ReactivityRanking data={data} />
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}

/* ---------- one quarter: result + reaction ---------- */
function QuarterRow({ r }: { r: ResultRow }) {
  const tagColor = TAG_COLOR[r.tag] ?? UI.grey;
  const move = r.reaction.priceMovePct;
  const moveColor = move == null ? UI.grey : move >= 0 ? UI.green : UI.red;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-black/[0.06] bg-white p-3 sm:flex-row sm:items-center">
      {/* result side */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="tnum text-[13.5px] font-bold text-fdc-ink">{r.quarter}</span>
          <Badge color={tagColor} soft>
            {r.tag}
          </Badge>
          {r.resultDate && <span className="text-[11px] text-fdc-grey">· {dateLabel(r.resultDate)}</span>}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          <YoY label="Revenue" pctVal={r.revenueYoYPct} raw={r.revenue} />
          <YoY label="Profit" pctVal={r.profitYoYPct} raw={r.netProfit} loss={r.netProfit != null && r.netProfit < 0} />
        </div>
      </div>

      <ArrowRight size={16} className="mx-1 hidden shrink-0 text-fdc-light sm:block" />

      {/* reaction side */}
      <div className="flex shrink-0 items-center gap-3 rounded-lg px-3 py-2" style={{ background: withAlpha(moveColor, 0.08) }}>
        <div className="text-center">
          <div className="text-[9.5px] font-semibold uppercase tracking-wide text-fdc-grey">Stock</div>
          <div className="tnum text-[18px] font-extrabold leading-none" style={{ color: moveColor }}>
            {move == null ? '—' : `${move >= 0 ? '+' : ''}${move}%`}
          </div>
        </div>
        <div className="border-l border-black/10 pl-3 text-[11px] leading-tight text-fdc-slate">
          <div>
            <span className="tnum font-semibold">{r.reaction.volumeSpikeX == null ? '—' : `${r.reaction.volumeSpikeX}×`}</span> volume
          </div>
          <div>
            <span className="tnum font-semibold">{pct(r.reaction.deliveryPct, 0)}</span> delivery
          </div>
        </div>
      </div>
    </div>
  );
}

function YoY({ label, pctVal, raw, loss }: { label: string; pctVal: number | null; raw: number | null; loss?: boolean }) {
  const up = pctVal != null ? pctVal >= 0 : !loss;
  const c = loss ? UI.red : up ? UI.green : UI.red;
  const Icon = up && !loss ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px]">
      <span className="text-fdc-grey">{label}</span>
      <Icon size={13} strokeWidth={2.6} style={{ color: c }} />
      <span className="tnum font-bold" style={{ color: c }}>
        {loss ? 'loss' : pctVal == null ? '—' : `${pctVal >= 0 ? '+' : ''}${pctVal}%`}
      </span>
      <span className="tnum text-[10.5px] text-fdc-grey">₹{num(raw)}cr</span>
    </span>
  );
}

/* ---------- price line with result + policy markers ---------- */
function PriceWithEvents({ data, company, rows }: { data: AppData; company: string; rows: ResultRow[] }) {
  const color = companyColor(company);
  const series = data.history.tickers[company];
  const pricePoints: PricePoint[] = useMemo(() => {
    const n = series.dates.length;
    const start = Math.max(0, n - 252);
    return series.dates.slice(start).map((date, i) => ({ date, close: series.close[start + i] ?? null }));
  }, [series]);
  const first = pricePoints[0]?.date ?? '0000';

  const markers: Marker[] = useMemo(() => {
    const out: Marker[] = [];
    for (const r of rows) {
      if (r.resultDate && r.resultDate >= first) {
        out.push({ date: r.resultDate, color, label: `${r.quarter} result`, detail: `${r.tag} quarter · stock ${r.reaction.priceMovePct == null ? '—' : (r.reaction.priceMovePct >= 0 ? '+' : '') + r.reaction.priceMovePct + '%'} next day` });
      }
    }
    for (const e of data.events?.events ?? []) {
      if (e.date >= first && (e.kind === 'RBI' || e.kind === 'FED')) {
        out.push({ date: e.date, color: EVENT_COLOR[e.kind], label: e.label, detail: e.kind === 'RBI' ? 'India central-bank rate decision' : 'US Federal Reserve decision' });
      }
    }
    return out;
  }, [rows, data.events, first, color]);

  return (
    <>
      <MarkedPriceLine points={pricePoints} markers={markers} color={color} height={230} />
      <p className="mt-2 text-[11.5px] leading-snug text-fdc-grey">
        Coloured dots mark the days results landed (company colour) and big rate decisions (<span style={{ color: UI.blue }}>RBI</span>,{' '}
        <span style={{ color: UI.purple }}>US Fed</span>). Hover any dot for what happened.
      </p>
    </>
  );
}

/* ---------- reactivity ranking ---------- */
function ReactivityRanking({ data }: { data: AppData }) {
  const bars: HBarDatum[] = useMemo(() => {
    const out: HBarDatum[] = [];
    for (const c of COMPANIES) {
      const rs = data.results?.tickers[c.key] ?? [];
      const moves = rs.map((r) => r.reaction.priceMovePct).filter((v): v is number => v != null).map(Math.abs);
      if (!moves.length) continue;
      const avg = moves.reduce((a, b) => a + b, 0) / moves.length;
      out.push({
        key: c.key,
        label: c.short,
        sublabel: c.sector,
        value: Math.round(avg * 10) / 10,
        color: c.color,
        valueLabel: `±${(Math.round(avg * 10) / 10).toFixed(1)}%`,
        note: `Average of ${moves.length} result-day moves`,
      });
    }
    return out.sort((a, b) => b.value - a.value);
  }, [data.results]);

  if (!bars.length) return <p className="py-6 text-center text-[12.5px] text-fdc-grey">Not enough result-day data yet.</p>;
  return (
    <>
      <HBars data={bars} format={(n) => `${n}%`} labelWidth={74} barSize={22} />
      <p className="mt-1 text-[11px] leading-snug text-fdc-grey">Bigger bar = the stock tends to swing more on the day it reports.</p>
    </>
  );
}

/* ---------- broker panel ---------- */
const STANCE_COLOR: Record<string, string> = { bullish: UI.green, neutral: UI.goldDark, bearish: UI.red };
function ratingColor(stance: string | null): string {
  return (stance && STANCE_COLOR[stance]) || UI.grey;
}

function BrokerPanel({ data, company }: { data: AppData; company: string }) {
  const color = companyColor(company);
  const calls = data.brokers?.tickers[company] ?? [];
  const mood = useMemo(() => {
    const m = { bullish: 0, neutral: 0, bearish: 0 };
    for (const c of calls) if (c.stance && m[c.stance] != null) m[c.stance]++;
    return m;
  }, [calls]);

  return (
    <Card>
      <CardHeader
        icon={MessageSquareText}
        accent={color}
        title="What brokers are saying"
        subtitle={calls.length ? `${calls.length} recent calls` : 'Latest research views'}
        right={
          calls.length ? (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <span style={{ color: UI.green }}>{mood.bullish}▲</span>
              <span style={{ color: UI.goldDark }}>{mood.neutral}●</span>
              <span style={{ color: UI.red }}>{mood.bearish}▼</span>
            </div>
          ) : undefined
        }
      />
      {calls.length ? (
        <div className="flex flex-col gap-2">
          {calls.slice(0, 6).map((c, i) => (
            <BrokerRow key={i} c={c} />
          ))}
        </div>
      ) : (
        <BrokerEmpty note={data.brokers?.note ?? null} />
      )}
    </Card>
  );
}

const RESULT_VIEW: Record<string, { label: string; color: string }> = {
  beat: { label: 'Beat', color: UI.green },
  inline: { label: 'In-line', color: UI.goldDark },
  miss: { label: 'Miss', color: UI.red },
};

function BrokerRow({ c }: { c: BrokerCall }) {
  const col = ratingColor(c.stance);
  const rv = c.resultView ? RESULT_VIEW[c.resultView] : null;
  const thesis = c.oneLineThesis && c.oneLineThesis !== c.headline ? c.oneLineThesis : null;
  const body = (
    <div className="rounded-lg border border-black/[0.06] px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-bold text-fdc-ink">{c.broker}</div>
          <div className="flex items-center gap-1.5 text-[10.5px] text-fdc-grey">
            {c.date ? dateLabel(c.date) : '—'}
            {rv && (
              <span className="rounded px-1 py-px text-[9.5px] font-bold" style={{ background: `${rv.color}1A`, color: rv.color }}>
                {rv.label}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {c.targetPrice != null && <span className="tnum text-[11.5px] text-fdc-slate">TP {priceInr(c.targetPrice)}</span>}
          {c.upsidePct != null && (
            <span className="tnum text-[11.5px] font-semibold" style={{ color: c.upsidePct >= 0 ? UI.green : UI.red }}>
              {c.upsidePct >= 0 ? '+' : ''}
              {c.upsidePct}%
            </span>
          )}
          {c.rating && (
            <Badge color={col} soft={false}>
              {c.rating}
            </Badge>
          )}
        </div>
      </div>
      {thesis && <p className="mt-1 text-[11px] leading-snug text-fdc-grey">“{thesis}”</p>}
    </div>
  );
  return c.url ? (
    <a href={c.url} target="_blank" rel="noreferrer" className="block transition hover:opacity-80">
      {body}
    </a>
  ) : (
    body
  );
}

function BrokerEmpty({ note }: { note: string | null }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-black/10 py-8 text-center">
      <Megaphone size={24} className="text-fdc-light" />
      <p className="text-[12.5px] font-semibold text-fdc-slate">No live broker calls yet</p>
      <p className="max-w-[16rem] text-[11px] leading-snug text-fdc-grey">
        {note || 'The live broker-research feed connects in the next build phase.'}
      </p>
    </div>
  );
}
