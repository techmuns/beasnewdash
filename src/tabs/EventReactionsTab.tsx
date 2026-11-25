import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Megaphone,
  Trophy,
  Landmark,
  MessageSquareText,
} from 'lucide-react';
import type { AppData, ResultRow, BrokerCall } from '../types';
import { COMPANIES, COMPANY_BY_KEY, companyColor, UI, shade } from '../lib/brand';
import { Card, CardHeader, PageHeader, Badge } from '../components/ui/Card';
import { Segmented } from '../components/ui/Controls';
import { Table, type Column } from '../components/ui/Table';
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
                  {meta?.name} — results and how the stock reacted
                  <Badge color={color} soft>
                    {meta?.sector}
                  </Badge>
                </span>
              }
              subtitle="Each quarter’s result, and how the stock moved the next day."
            />
            {rows.length ? (
              <QuarterTable rows={rows} accent={shade(color, -0.22)} />
            ) : (
              <p className="py-8 text-center text-[13px] text-fdc-grey">No quarterly results on record yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader
              icon={Landmark}
              accent={color}
              title="Results & policy days on the price"
              subtitle="Result dates and RBI / US-Fed decisions, on the last 12 months of price"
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

/* ---------- results, as a simple table ---------- */
function QuarterTable({ rows, accent }: { rows: ResultRow[]; accent: string }) {
  const columns: Column<ResultRow>[] = [
    {
      key: 'quarter',
      header: 'Quarter',
      align: 'left',
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="tnum font-bold text-fdc-ink">{r.quarter}</span>
          <Badge color={TAG_COLOR[r.tag] ?? UI.grey} soft>
            {r.tag}
          </Badge>
          {r.resultDate && <span className="hidden text-[10.5px] text-fdc-grey sm:inline">{dateLabel(r.resultDate)}</span>}
        </div>
      ),
    },
    { key: 'rev', header: 'Revenue', align: 'right', render: (r) => <YoYCell pctVal={r.revenueYoYPct} raw={r.revenue} /> },
    {
      key: 'profit',
      header: 'Profit',
      align: 'right',
      render: (r) => <YoYCell pctVal={r.profitYoYPct} raw={r.netProfit} loss={r.netProfit != null && r.netProfit < 0} />,
    },
    {
      key: 'react',
      header: 'Next day',
      align: 'right',
      headerHint: 'How the stock moved the next trading day',
      render: (r) => {
        const m = r.reaction.priceMovePct;
        const c = m == null ? UI.grey : m >= 0 ? UI.green : UI.red;
        return (
          <span className="tnum text-[14px] font-extrabold" style={{ color: c }}>
            {m == null ? '—' : `${m >= 0 ? '+' : ''}${m}%`}
          </span>
        );
      },
    },
    {
      key: 'vol',
      header: 'Volume',
      align: 'right',
      headerHint: 'How busy trading was vs a normal day',
      render: (r) => <span className="tnum text-fdc-slate">{r.reaction.volumeSpikeX == null ? '—' : `${r.reaction.volumeSpikeX}×`}</span>,
    },
    {
      key: 'kept',
      header: 'Kept',
      align: 'right',
      headerHint: 'Share of that day’s volume people kept (delivery)',
      render: (r) => <span className="tnum text-fdc-slate">{pct(r.reaction.deliveryPct, 0)}</span>,
    },
  ];
  return <Table columns={columns} rows={rows} getKey={(r) => r.quarter} dense accent={accent} stickyHeader={false} />;
}

function YoYCell({ pctVal, raw, loss }: { pctVal: number | null; raw: number | null; loss?: boolean }) {
  const up = pctVal != null ? pctVal >= 0 : !loss;
  const c = loss ? UI.red : up ? UI.green : UI.red;
  return (
    <span className="inline-flex items-baseline justify-end gap-1.5">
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

const RESULT_VIEW: Record<string, { label: string; color: string; hint: string }> = {
  beat: { label: 'Beat estimates', color: UI.green, hint: 'This broker says the quarter came in ahead of market estimates.' },
  inline: { label: 'In line', color: UI.goldDark, hint: 'This broker says the quarter was roughly in line with estimates.' },
  miss: { label: 'Missed estimates', color: UI.red, hint: 'This broker says the quarter fell short of market estimates.' },
};

function BrokerRow({ c }: { c: BrokerCall }) {
  const col = ratingColor(c.stance);
  const rv = c.resultView ? RESULT_VIEW[c.resultView] : null;
  // Always show the broker's own reasoning (skip only a generic placeholder headline).
  const detail = c.oneLineThesis || (c.headline && !/research note$|published a report$/i.test(c.headline) ? c.headline : null);
  const body = (
    <div className="rounded-lg border border-black/[0.06] px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-bold text-fdc-ink">{c.broker}</div>
          <div className="flex items-center gap-1.5 text-[10.5px] text-fdc-grey">
            {c.date ? dateLabel(c.date) : '—'}
            {rv && (
              <span title={rv.hint} className="cursor-help whitespace-nowrap rounded px-1 py-px text-[9.5px] font-bold" style={{ background: `${rv.color}1A`, color: rv.color }}>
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
      {detail && <p className="mt-1 text-[11px] leading-snug text-fdc-grey">“{detail}”</p>}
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
