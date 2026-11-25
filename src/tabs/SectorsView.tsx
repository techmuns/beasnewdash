import { useMemo, useState } from 'react';
import { Layers, Landmark, Grid3x3, ChevronDown, Star, TrendingUp } from 'lucide-react';
import type { AppData, Sector } from '../types';
import { UI } from '../lib/brand';
import { Card, CardHeader } from '../components/ui/Card';
import { Segmented } from '../components/ui/Controls';
import { HBars, type HBarDatum } from '../components/charts/Bars';

// green(low) → gold → red(high) for a 0..1 intensity.
function gyr(t: number): string {
  const c = Math.max(0, Math.min(1, t));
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
  const to2 = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${to2(ch[0])}${to2(ch[1])}${to2(ch[2])}`;
}

type PolicyKind = 'RBI' | 'FED';

export default function SectorsView({ data }: { data: AppData }) {
  const [policy, setPolicy] = useState<PolicyKind>('RBI');
  const sectors = data.sectors?.sectors;

  const entries = useMemo(() => (sectors ? Object.entries(sectors) : []), [sectors]);
  const byEarnings = useMemo(
    () => [...entries].sort((a, b) => (b[1].earnings.avgAbsMovePct ?? 0) - (a[1].earnings.avgAbsMovePct ?? 0)),
    [entries]
  );

  if (!entries.length) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-2 py-12 text-center">
          <Layers size={26} className="text-fdc-light" />
          <p className="text-[13px] font-semibold text-fdc-slate">Sector comparison is being computed</p>
          <p className="text-[11.5px] text-fdc-grey">The sector pipeline runs in the daily refresh — check back shortly.</p>
        </div>
      </Card>
    );
  }

  // global max across every reaction cell, for an honest heat ramp
  const allVals = entries.flatMap(([, s]) => [s.earnings.avgAbsMovePct, s.events.RBI.avgAbsMovePct, s.events.FED.avgAbsMovePct]).filter((v): v is number => v != null);
  const maxVal = Math.max(0.1, ...allVals);

  const earningsBars: HBarDatum[] = byEarnings.map(([name, s]) => ({
    key: name,
    label: shortSector(name),
    sublabel: `${s.earnings.quarters} results${s.lowConfidence ? ' · thin' : ''}`,
    value: s.earnings.avgAbsMovePct ?? 0,
    color: s.color,
    valueLabel: `±${(s.earnings.avgAbsMovePct ?? 0).toFixed(1)}%`,
    note: `Average ${s.earnings.avgVolumeSpikeX ?? '—'}× normal volume on result days`,
  }));

  const policyBars: HBarDatum[] = [...entries]
    .sort((a, b) => (b[1].events[policy].avgAbsMovePct ?? 0) - (a[1].events[policy].avgAbsMovePct ?? 0))
    .map(([name, s]) => ({
      key: name,
      label: shortSector(name),
      sublabel: `${s.events[policy].n} ${policy === 'RBI' ? 'RBI' : 'Fed'} days`,
      value: s.events[policy].avgAbsMovePct ?? 0,
      color: s.color,
      valueLabel: `±${(s.events[policy].avgAbsMovePct ?? 0).toFixed(1)}%`,
    }));

  const topEarn = byEarnings[0];
  const topRbi = [...entries].sort((a, b) => (b[1].events.RBI.avgAbsMovePct ?? 0) - (a[1].events.RBI.avgAbsMovePct ?? 0))[0];

  return (
    <div className="flex flex-col gap-4">
      {/* one-line answer */}
      <div className="rounded-xl border border-black/[0.06] bg-white px-4 py-3 shadow-card">
        <p className="text-[13px] leading-snug text-fdc-slate">
          The sector that moves most on earnings is{' '}
          <span className="font-bold" style={{ color: topEarn[1].color }}>{shortSector(topEarn[0])}</span>{' '}
          (±{(topEarn[1].earnings.avgAbsMovePct ?? 0).toFixed(1)}% the next day). On RBI rate decisions it’s{' '}
          <span className="font-bold" style={{ color: topRbi[1].color }}>{shortSector(topRbi[0])}</span>.
        </p>
      </div>

      {/* two ranked bars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={TrendingUp} accent={UI.green} title="Reacts most to earnings" subtitle="Avg next-day swing after a result" />
          <HBars data={earningsBars} format={(n) => `${n}%`} labelWidth={118} barSize={24} axisTicks={4} />
        </Card>
        <Card>
          <CardHeader
            icon={Landmark}
            accent={policy === 'RBI' ? UI.blue : UI.purple}
            title="Reacts most to policy"
            subtitle={policy === 'RBI' ? 'Avg swing on RBI rate-decision days' : 'Avg swing on US-Fed decision days'}
            right={
              <Segmented
                value={policy}
                size="sm"
                options={[{ value: 'RBI', label: 'RBI' }, { value: 'FED', label: 'US Fed' }]}
                onChange={(v) => setPolicy(v as PolicyKind)}
                accent={policy === 'RBI' ? UI.blue : UI.purple}
              />
            }
          />
          <HBars data={policyBars} format={(n) => `${n}%`} labelWidth={118} barSize={24} axisTicks={4} />
        </Card>
      </div>

      {/* heat grid + drill-down */}
      <Card>
        <CardHeader icon={Grid3x3} title="Who reacts to what?" subtitle="Average move around each event — deeper colour = bigger reaction. Tap a sector for its stocks." />
        <HeatGrid rows={byEarnings} maxVal={maxVal} />
        <div className="mt-3 flex items-center gap-2 text-[11px] text-fdc-grey">
          <span>Moves less</span>
          <span className="h-2 w-28 rounded-full" style={{ background: 'linear-gradient(90deg,#00973D,#EFAE0E,#D91701)' }} />
          <span>Moves more</span>
          <span className="ml-auto">Colours compare all cells; the % is the real number.</span>
        </div>
      </Card>
    </div>
  );
}

function HeatGrid({ rows, maxVal }: { rows: [string, Sector][]; maxVal: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const cols: { key: 'earnings' | 'RBI' | 'FED'; label: string }[] = [
    { key: 'earnings', label: 'Earnings' },
    { key: 'RBI', label: 'RBI' },
    { key: 'FED', label: 'US Fed' },
  ];
  const valOf = (s: Sector, k: string) => (k === 'earnings' ? s.earnings.avgAbsMovePct : s.events[k as 'RBI' | 'FED'].avgAbsMovePct);
  const nOf = (s: Sector, k: string) => (k === 'earnings' ? s.earnings.quarters : s.events[k as 'RBI' | 'FED'].n);

  return (
    <div className="overflow-hidden rounded-xl border border-black/[0.06]">
      {/* header */}
      <div className="grid grid-cols-[1.5fr_1fr_1fr_1fr] bg-fdc-offwhite text-[10.5px] font-semibold uppercase tracking-wide text-fdc-grey">
        <div className="px-3 py-2">Sector</div>
        {cols.map((c) => (
          <div key={c.key} className="px-2 py-2 text-center">
            {c.label}
          </div>
        ))}
      </div>
      {rows.map(([name, s], i) => {
        const isOpen = open === name;
        return (
          <div key={name} className={i % 2 ? 'bg-black/[0.015]' : ''}>
            <button
              onClick={() => setOpen(isOpen ? null : name)}
              className="grid w-full grid-cols-[1.5fr_1fr_1fr_1fr] items-center text-left"
            >
              <div className="flex items-center gap-1.5 px-3 py-2.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
                <span className="truncate text-[12.5px] font-bold text-fdc-ink">{shortSector(name)}</span>
                {s.lowConfidence && (
                  <span className="rounded bg-fdc-gold/20 px-1 text-[8.5px] font-bold uppercase text-fdc-gold-dark">thin</span>
                )}
                <ChevronDown size={14} className={`ml-auto shrink-0 text-fdc-grey transition ${isOpen ? 'rotate-180' : ''}`} />
              </div>
              {cols.map((c) => {
                const v = valOf(s, c.key);
                const bg = v == null ? '#D8D8D8' : gyr(v / maxVal);
                return (
                  <div key={c.key} className="px-1.5 py-1.5">
                    <div className="grid place-items-center rounded-md py-1.5" style={{ background: bg }} title={`${nOf(s, c.key)} samples`}>
                      <span className="tnum text-[12.5px] font-extrabold text-white" style={{ textShadow: '0 1px 2px rgba(0,0,0,0.25)' }}>
                        {v == null ? '—' : `±${v.toFixed(1)}`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </button>
            {isOpen && (
              <div className="bg-white px-3 pb-3 pt-1">
                <div className="mb-1 text-[10.5px] text-fdc-grey">
                  {s.members.length} stocks · based on {s.earnings.quarters} earnings & {s.events.RBI.n + s.events.FED.n} policy observations
                  {s.lowConfidence && ' · low confidence (thin sample)'}
                </div>
                {s.perMember.map((m) => (
                  <div key={m.ticker} className="grid grid-cols-[1.5fr_1fr_1fr_1fr] items-center border-t border-black/[0.04] py-1.5 text-[11.5px]">
                    <span className="flex items-center gap-1 truncate pr-2">
                      {m.core && <Star size={11} className="shrink-0 fill-fdc-gold text-fdc-gold" />}
                      <span className={`truncate ${m.core ? 'font-bold text-fdc-ink' : 'text-fdc-slate'}`}>{m.name}</span>
                    </span>
                    <MemberCell v={m.earningsAvgAbsMovePct} n={m.earningsN} />
                    <MemberCell v={m.rbiAvgAbsMovePct} n={m.rbiN} />
                    <MemberCell v={m.fedAvgAbsMovePct} n={m.fedN} />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MemberCell({ v, n }: { v: number | null; n: number }) {
  return (
    <span className="text-center">
      <span className="tnum font-semibold text-fdc-slate">{v == null ? '—' : `±${v.toFixed(1)}%`}</span>
      {n > 0 && <span className="tnum ml-1 text-[9.5px] text-fdc-grey">({n})</span>}
    </span>
  );
}

function shortSector(name: string): string {
  return name.replace(' / Cloud', '').replace(' / Finance', '');
}
