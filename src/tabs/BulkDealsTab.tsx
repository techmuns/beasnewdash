import { useEffect, useMemo, useState } from 'react';
import { Handshake, ArrowDownRight, ArrowUpRight, Inbox } from 'lucide-react';
import type { AppData, Deal } from '../types';
import { COMPANY_BY_KEY, companyColor, UI } from '../lib/brand';
import { Card, CardHeader, PageHeader, Badge } from '../components/ui/Card';
import { Segmented } from '../components/ui/Controls';
import { Table, type Column } from '../components/ui/Table';
import { Legend } from '../components/charts/ChartBase';
import { MarkedPriceLine, type Marker, type PricePoint } from '../components/charts/MarkedPriceLine';
import { compactShares, priceInr, dateLabel } from '../lib/format';

type DealType = 'bulk' | 'block';

export default function BulkDealsTab({ data, company }: { data: AppData; company: string }) {
  const color = companyColor(company);
  const meta = COMPANY_BY_KEY[company];
  const all = data.deals?.tickers[company] ?? [];
  const bulkN = all.filter((d) => d.dealType === 'bulk').length;
  const blockN = all.filter((d) => d.dealType === 'block').length;
  // Land on whichever type actually has deals for this company (prefer bulk),
  // so the first view isn't an empty state; reset when the company changes.
  const smartDefault: DealType = bulkN > 0 ? 'bulk' : blockN > 0 ? 'block' : 'bulk';
  const [type, setType] = useState<DealType>(smartDefault);
  useEffect(() => {
    setType(bulkN > 0 ? 'bulk' : blockN > 0 ? 'block' : 'bulk');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company]);
  const deals = useMemo(() => all.filter((d) => d.dealType === type), [all, type]);

  // Price line spanning from the earliest deal of this type (so even old deals
  // are visible) through today — but never less than ~12 months for context.
  // Every deal of the selected type is plotted, so the toggle count == what's on
  // the chart.
  const series = data.history.tickers[company];
  const pricePoints: PricePoint[] = useMemo(() => {
    const n = series.dates.length;
    let start = Math.max(0, n - 252);
    if (deals.length) {
      const earliest = deals.reduce((m, d) => (d.date < m ? d.date : m), deals[0].date);
      let idx = series.dates.findIndex((dt) => dt >= earliest);
      if (idx < 0) idx = 0; // deal older than all price data → from data start
      start = Math.max(0, Math.min(start, idx));
    }
    return series.dates.slice(start).map((date, i) => ({ date, close: series.close[start + i] ?? null }));
  }, [series, deals]);
  const markers: Marker[] = useMemo(
    () =>
      deals.map((d) => ({
        date: d.date,
        color: d.side === 'SELL' ? UI.red : UI.green,
        label: `${d.side === 'SELL' ? 'Sold' : 'Bought'}: ${short(d.clientName)}`,
        detail: `${compactShares(d.quantity)} shares @ ${priceInr(d.price)} · ${type} deal`,
      })),
    [deals, type]
  );

  const columns: Column<Deal>[] = [
    { key: 'date', header: 'Date', sortable: true, sortValue: (r) => r.date, render: (r) => <span className="tnum">{dateLabel(r.date)}</span> },
    {
      key: 'client',
      header: 'Who',
      render: (r) => <span className="font-medium text-fdc-ink">{short(r.clientName)}</span>,
    },
    {
      key: 'side',
      header: 'Side',
      align: 'center',
      sortable: true,
      sortValue: (r) => r.side ?? '',
      render: (r) =>
        r.side ? (
          <Badge color={r.side === 'BUY' ? UI.green : UI.red} soft>
            {r.side === 'BUY' ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
            {r.side}
          </Badge>
        ) : (
          <span className="text-fdc-grey">—</span>
        ),
    },
    { key: 'qty', header: 'Quantity', align: 'right', sortable: true, sortValue: (r) => r.quantity ?? 0, render: (r) => <span className="tnum">{compactShares(r.quantity)}</span> },
    { key: 'price', header: 'Price', align: 'right', sortable: true, sortValue: (r) => r.price ?? 0, render: (r) => <span className="tnum">{priceInr(r.price)}</span> },
    {
      key: 'after',
      header: '5-day after',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.after5dPct ?? -999,
      headerHint: 'Price change over the 5 trading days after the deal',
      render: (r) =>
        r.after5dPct == null ? (
          <span className="text-fdc-grey">—</span>
        ) : (
          <span className="tnum font-semibold" style={{ color: r.after5dPct >= 0 ? UI.green : UI.red }}>
            {r.after5dPct >= 0 ? '+' : ''}
            {r.after5dPct}%
          </span>
        ),
    },
  ];

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={Handshake}
        title="Bulk Deals"
        accent={color}
        right={
          <Segmented
            value={type}
            options={[
              { value: 'bulk', label: `Bulk (${bulkN})` },
              { value: 'block', label: `Block (${blockN})` },
            ]}
            onChange={(v) => setType(v as DealType)}
            accent={color}
          />
        }
      />

      <div className="flex flex-col gap-4">
        {/* price line with deal markers */}
        <Card>
          <CardHeader
            icon={Handshake}
            accent={color}
            title={
              <span className="flex items-center gap-2">
                {meta?.name}
                <Badge color={color} soft>
                  {meta?.sector}
                </Badge>
              </span>
            }
            subtitle="Big buyers & sellers, marked on the price"
            right={
              <Legend
                items={[
                  { label: 'Bought', color: UI.green, shape: 'dot' },
                  { label: 'Sold', color: UI.red, shape: 'dot' },
                ]}
              />
            }
          />
          {markers.length > 0 ? (
            <MarkedPriceLine points={pricePoints} markers={markers} color={color} height={248} />
          ) : (
            <EmptyPrice name={meta?.name ?? ''} type={type} />
          )}
          <p className="mt-2 text-[11.5px] leading-snug text-fdc-grey">
            Each dot is a reported {type} deal. <span style={{ color: UI.green }}>Green = a big buyer stepped in</span>,{' '}
            <span style={{ color: UI.red }}>red = a big seller stepped out</span>. Hover a dot for who and how much.
          </p>
        </Card>

        {/* deals table — full width so every column fits */}
        <Card pad>
          <CardHeader icon={Inbox} accent={color} title={`${cap(type)} deals`} subtitle={`${deals.length} reported · newest first`} />
          {deals.length > 0 ? (
            <Table columns={columns} rows={deals} getKey={(r) => `${r.date}-${r.clientName}-${r.side}-${r.quantity}-${r.price}`} initialSort={{ key: 'date', dir: 'desc' }} maxHeight={360} accent={color} />
          ) : (
            <EmptyState name={meta?.name ?? ''} type={type} />
          )}
        </Card>
      </div>
    </div>
  );
}

function EmptyState({ name, type }: { name: string; type: DealType }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-black/10 py-10 text-center">
      <Inbox size={26} className="text-fdc-light" />
      <p className="text-[13px] font-semibold text-fdc-slate">No {type} deals on record</p>
      <p className="max-w-xs text-[11.5px] leading-snug text-fdc-grey">
        Big block trades are rarer in steady, widely-held names like {name}. We’ll surface them here the moment one is reported.
      </p>
    </div>
  );
}
function EmptyPrice({ name, type }: { name: string; type: DealType }) {
  return (
    <div className="flex h-[248px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-black/10 text-center">
      <Handshake size={26} className="text-fdc-light" />
      <p className="text-[13px] font-semibold text-fdc-slate">No {type} deals to plot for {name}</p>
      <p className="text-[11.5px] text-fdc-grey">Switch Bulk / Block above, or pick another company.</p>
    </div>
  );
}

const short = (name: string | null) => {
  if (!name) return 'Unknown';
  return name
    .replace(/\b(LLP|LIMITED|LTD|PVT|PRIVATE|INDIA|FUND|AIF|THE)\b\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 34) || name.slice(0, 34);
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
