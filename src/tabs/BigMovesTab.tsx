import { useMemo, useState } from 'react';
import { Zap, ArrowUpRight, ArrowDownRight, ExternalLink, Sparkles, Info } from 'lucide-react';
import type { AppData, BigMove } from '../types';
import { COMPANIES, COMPANY_BY_KEY, companyColor, UI, withAlpha } from '../lib/brand';
import { Card, CardHeader, PageHeader, Badge } from '../components/ui/Card';
import { Segmented } from '../components/ui/Controls';
import { pct, priceInr, dateLabel } from '../lib/format';

type Dir = 'all' | 'up' | 'down';
const DIR_OPTS = [
  { value: 'all', label: 'All' },
  { value: 'up', label: '▲ Up' },
  { value: 'down', label: '▼ Down' },
];

const WHY_BADGE: Record<string, { label: string; color: string }> = {
  reported: { label: 'Reported reason', color: UI.green },
  possible: { label: 'Possible driver', color: UI.goldDark },
  unknown: { label: 'No clear reason found', color: UI.grey },
};

export default function BigMovesTab({ data, company, compareAll }: { data: AppData; company: string; compareAll: boolean }) {
  const [dir, setDir] = useState<Dir>('all');
  const aiOff = data.bigMoves && data.bigMoves.aiConfigured === false;

  const rows: BigMove[] = useMemo(() => {
    const src = data.bigMoves?.tickers ?? {};
    let list: BigMove[] = compareAll ? COMPANIES.flatMap((c) => src[c.key] ?? []) : src[company] ?? [];
    if (dir !== 'all') list = list.filter((m) => m.direction === dir);
    list = [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
    return list;
  }, [data.bigMoves, company, compareAll, dir]);

  const shown = rows.slice(0, compareAll ? 30 : 24);
  const accent = compareAll ? UI.orange : companyColor(company);

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={Zap}
        title="Big Moves"
        subtitle="Every day the stock jumped or dropped more than 5%. What actually caused it? We check the real filings, results and deals — and say so honestly, or say we don’t know."
        accent={accent}
        right={<Segmented value={dir} options={DIR_OPTS} onChange={(v) => setDir(v as Dir)} accent={accent} />}
      />

      {aiOff && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-fdc-blue/20 bg-fdc-blue/[0.05] px-3.5 py-2.5 text-[12px] text-fdc-slate">
          <Info size={15} className="mt-0.5 shrink-0 text-fdc-blue" />
          <span>
            The moves and their evidence are live. The AI “why did it move?” explainer activates once the Bedrock key is configured — until then each move shows its evidence count honestly, never a guessed reason.
          </span>
        </div>
      )}

      <Card pad>
        <CardHeader
          icon={Sparkles}
          accent={accent}
          title={compareAll ? 'All 5 — biggest daily moves' : `${COMPANY_BY_KEY[company]?.name} — moves over 5%`}
          subtitle={`${rows.length} day${rows.length === 1 ? '' : 's'}${dir !== 'all' ? ` (${dir})` : ''} · newest first`}
        />
        {shown.length ? (
          <div className="flex flex-col gap-2">
            {shown.map((m, i) => (
              <MoveRow key={`${m.ticker}-${m.date}-${i}`} m={m} showCompany={compareAll} />
            ))}
            {rows.length > shown.length && (
              <p className="pt-1 text-center text-[11.5px] text-fdc-grey">Showing the {shown.length} most recent of {rows.length}.</p>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <Zap size={26} className="text-fdc-light" />
            <p className="text-[13px] font-semibold text-fdc-slate">No {dir !== 'all' ? dir : ''} moves over 5% on record</p>
            <p className="text-[11.5px] text-fdc-grey">Steady, widely-held names rarely swing this hard.</p>
          </div>
        )}
      </Card>
    </div>
  );
}

function MoveRow({ m, showCompany }: { m: BigMove; showCompany: boolean }) {
  const co = COMPANY_BY_KEY[m.ticker];
  const up = m.direction === 'up';
  const moveColor = up ? UI.green : UI.red;
  const why = WHY_BADGE[m.why?.status ?? 'unknown'];
  const spike = m.volumeSpikeX != null && m.volumeSpikeX >= 2;

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-black/[0.06] bg-white p-3 sm:flex-row sm:items-center">
      {/* move pill */}
      <div
        className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 sm:w-[188px]"
        style={{ background: withAlpha(moveColor, 0.08) }}
      >
        <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: moveColor, color: '#fff' }}>
          {up ? <ArrowUpRight size={18} strokeWidth={2.6} /> : <ArrowDownRight size={18} strokeWidth={2.6} />}
        </span>
        <div>
          <div className="tnum text-[18px] font-extrabold leading-none" style={{ color: moveColor }}>
            {up ? '+' : ''}
            {m.movePct}%
          </div>
          <div className="mt-0.5 text-[11px] text-fdc-grey">
            <span className="tnum">{dateLabel(m.date)}</span>
            {showCompany && co && (
              <>
                {' · '}
                <span className="font-semibold" style={{ color: co.color }}>
                  {co.short}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* context chips */}
      <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
        <Badge color={spike ? '#EFAE0E' : UI.grey} soft>
          {m.volumeSpikeX == null ? '—' : `${m.volumeSpikeX}×`} vol
        </Badge>
        <Badge color={UI.blue} soft>
          {pct(m.deliveryPct, 0)} deliv
        </Badge>
        {m.close != null && <span className="tnum text-fdc-grey">{priceInr(m.close)}</span>}
      </div>

      {/* reason */}
      <div className="min-w-0 flex-1 sm:border-l sm:border-black/[0.06] sm:pl-3">
        <div className="flex items-center gap-2">
          <Badge color={why.color} soft={why.color !== UI.grey}>
            {why.label}
          </Badge>
          {m.why?.source?.url && (
            <a
              href={m.why.source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
              style={{ color: moveColor }}
            >
              {m.why.source.publisher || 'source'} <ExternalLink size={11} />
            </a>
          )}
          {!m.why?.source?.url && m.why?.source?.publisher && (
            <span className="text-[11px] font-semibold text-fdc-grey">{m.why.source.publisher}</span>
          )}
        </div>
        <p className="mt-1 text-[12.5px] leading-snug text-fdc-slate">
          {m.why?.reason || <span className="text-fdc-grey">{whyNote(m)}</span>}
        </p>
      </div>
    </div>
  );
}

function whyNote(m: BigMove): string {
  if (m.why?.note) return m.why.note;
  if (m.why?.evidenceCount) return `${m.why.evidenceCount} evidence item(s) found — awaiting the AI explainer.`;
  return 'No filing, result, deal or broker note lined up with this day.';
}
