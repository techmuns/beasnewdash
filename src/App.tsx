import { useState } from 'react';
import {
  BarChart3,
  Zap,
  CalendarClock,
  Handshake,
  Thermometer,
  Loader2,
  AlertTriangle,
  Layers,
} from 'lucide-react';
import { useAppData } from './lib/data';
import { Header } from './components/Header';
import { Tabs, type TabDef } from './components/ui/Tabs';
import { PillRow, Toggle } from './components/ui/Controls';
import { COMPANIES } from './lib/brand';
import VolumeDeliveryTab from './tabs/VolumeDeliveryTab';
import ComingSoon from './tabs/ComingSoon';

type TabKey = 'voldel' | 'moves' | 'events' | 'bulk' | 'vol';

const TABS: TabDef<TabKey>[] = [
  { key: 'voldel', label: 'Volume & Delivery', icon: BarChart3 },
  { key: 'moves', label: 'Big Moves', icon: Zap, soon: true },
  { key: 'events', label: 'Event Reactions', icon: CalendarClock, soon: true },
  { key: 'bulk', label: 'Bulk Deals', icon: Handshake, soon: true },
  { key: 'vol', label: 'Volatility', icon: Thermometer, soon: true },
];

export default function App() {
  const [tab, setTab] = useState<TabKey>('voldel');
  const [company, setCompany] = useState<string>(COMPANIES[0].key);
  const [compareAll, setCompareAll] = useState(false);
  const state = useAppData();

  const companyOpts = COMPANIES.map((c) => ({ value: c.key, label: c.short, color: c.color }));

  return (
    <div className="min-h-screen bg-fdc-offwhite">
      <Header meta={state.status === 'ready' ? state.data.metadata : undefined} />

      <div className="mx-auto max-w-[1240px] px-4 sm:px-6">
        {/* sticky tab bar */}
        <div className="sticky top-[57px] z-30 -mx-4 border-b border-black/[0.06] bg-fdc-offwhite/95 px-4 pt-1.5 backdrop-blur sm:-mx-6 sm:px-6">
          <Tabs tabs={TABS} active={tab} onChange={setTab} />
        </div>

        {/* global controls: company switcher + compare-all */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <div className={compareAll ? 'pointer-events-none opacity-40 transition' : 'transition'}>
            <PillRow value={company} options={companyOpts} onChange={setCompany} />
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-black/[0.06] bg-white px-3 py-1.5 shadow-card">
            <Layers size={15} className="text-fdc-grey" />
            <Toggle checked={compareAll} onChange={setCompareAll} label="Compare all 5" />
          </div>
        </div>

        <main className="pb-10">
          {state.status === 'loading' && <LoadingState />}
          {state.status === 'error' && <ErrorState message={state.error} />}
          {state.status === 'ready' && (
            <>
              {tab === 'voldel' && (
                <VolumeDeliveryTab data={state.data} company={company} compareAll={compareAll} />
              )}
              {tab === 'moves' && (
                <ComingSoon
                  icon={Zap}
                  accent="#F36D06"
                  title="Big Moves"
                  subtitle="Why did a stock jump or drop more than 5% in a day?"
                  blurb="We’ll catch every big daily move and explain it in one plain-English line — tying the move to the volume, delivery and news behind it."
                  bullets={['>5% move detector', 'AI “why did it move” explainer', 'Volume & delivery context']}
                />
              )}
              {tab === 'events' && (
                <ComingSoon
                  icon={CalendarClock}
                  accent="#2E7CE4"
                  title="Event Reactions"
                  subtitle="How the stock reacted around earnings and big announcements"
                  blurb="We’ll line up results days and major announcements against the price and delivery reaction in the days that followed."
                  bullets={['Earnings reactions', 'Announcement timeline', 'Before / after delivery']}
                />
              )}
              {tab === 'bulk' && (
                <ComingSoon
                  icon={Handshake}
                  accent="#8E44AD"
                  title="Bulk Deals"
                  subtitle="When big investors buy or sell large blocks"
                  blurb="We’ll surface exchange-reported bulk and block deals — who bought, who sold, and how it lines up with the delivery spikes you see here."
                  bullets={['Bulk & block deals', 'Buyer / seller names', 'Linked to volume spikes']}
                />
              )}
              {tab === 'vol' && (
                <ComingSoon
                  icon={Thermometer}
                  accent="#D91701"
                  title="Volatility"
                  subtitle="How jumpy has the stock been?"
                  blurb="A calm-to-wild view of how much each stock swings day to day — so a spike in volume can be read against how volatile the stock normally is."
                  bullets={['Daily swing range', 'Calm vs wild bands', 'Risk at a glance']}
                />
              )}
            </>
          )}
        </main>
      </div>

      <footer className="mx-auto max-w-[1240px] px-4 pb-8 pt-2 sm:px-6">
        <p className="text-[11px] leading-snug text-fdc-grey">
          Phase 1 · Price &amp; volume from Yahoo Finance, delivery from NSE bhavcopy, fundamentals from screener.in.
          Figures are end-of-day and for information only — not investment advice.
        </p>
      </footer>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="grid place-items-center py-28 text-center">
      <Loader2 className="mb-3 animate-spin text-fdc-green" size={32} />
      <p className="text-[13px] font-medium text-fdc-grey">Loading volume &amp; delivery data…</p>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-fdc-red/20 bg-fdc-red/[0.04] p-6 text-center">
      <AlertTriangle className="mx-auto mb-2 text-fdc-red" size={28} />
      <h3 className="text-[15px] font-bold text-fdc-ink">Couldn’t load the data</h3>
      <p className="mt-1 text-[13px] text-fdc-grey">{message}</p>
      <p className="mt-3 text-[12px] text-fdc-grey">
        Run <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px]">npm run data</code> to generate{' '}
        <code className="font-mono text-[11px]">public/data/</code>, then reload.
      </p>
    </div>
  );
}
