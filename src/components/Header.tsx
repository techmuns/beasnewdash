import { Activity } from 'lucide-react';
import type { Metadata } from '../types';
import { dateLabel, sinceLabel } from '../lib/format';

export function Header({ meta }: { meta?: Metadata | null }) {
  const from = meta?.dateRange.from;
  const to = meta?.dateRange.to;
  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
      {/* colourful brand bar — all five company hues */}
      <div
        className="h-1 w-full"
        style={{
          background:
            'linear-gradient(90deg, #F36D06 0%, #00A65B 27%, #2E7CE4 52%, #8E44AD 76%, #D91701 100%)',
        }}
      />
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-fdc-ink text-white">
            <Activity size={19} strokeWidth={2.4} />
          </span>
          <div>
            <h1 className="text-[15px] font-extrabold leading-tight text-fdc-ink sm:text-[17px]">
              Volume &amp; Delivery Dashboard
            </h1>
            <p className="hidden text-[11.5px] leading-tight text-fdc-grey sm:block">
              How much traded stock is actually bought to keep — vs day-trade churn — across 5 Indian companies
            </p>
          </div>
        </div>
        {meta && (
          <div className="hidden text-right md:block">
            <div className="flex items-center justify-end gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-fdc-green" />
              <span className="text-[11px] font-semibold text-fdc-slate">
                Updated {sinceLabel(meta.generatedAt)}
              </span>
            </div>
            {from && to && (
              <p className="tnum mt-0.5 text-[11px] text-fdc-grey">
                {dateLabel(from)} – {dateLabel(to)} · {meta.tradingDays} sessions
              </p>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
