import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import type { FundamentalsRow } from '../types';
import { UI } from '../lib/brand';
import { pct, num } from '../lib/format';

interface Tile {
  label: string;
  hint: string;
  value: number | null;
  display: string;
  // direction for colour/arrow; null = neutral/unknown
  dir: 'up' | 'down' | null;
}

function tileColor(dir: Tile['dir']): string {
  if (dir === 'up') return UI.green;
  if (dir === 'down') return UI.red;
  return UI.grey;
}

/** A small, sparing fundamentals strip — answers "is the buying backed by a good
 *  business?" with 3 tinted tiles. Not a KPI wall. */
export function FundamentalsStrip({ f }: { f: FundamentalsRow | null | undefined }) {
  const tiles: Tile[] = [
    {
      label: 'Revenue growth',
      hint: 'sales, 3-yr',
      value: f?.revenueGrowthPct ?? null,
      display: pct(f?.revenueGrowthPct, 0),
      dir: dirOf(f?.revenueGrowthPct),
    },
    {
      label: 'Profit growth',
      hint: 'net profit, 3-yr',
      value: f?.profitGrowthPct ?? null,
      display: pct(f?.profitGrowthPct, 0),
      dir: dirOf(f?.profitGrowthPct),
    },
    profitabilityTile(f),
  ];

  return (
    <div>
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        {tiles.map((t) => {
          const c = tileColor(t.dir);
          const Icon = t.dir === 'up' ? TrendingUp : t.dir === 'down' ? TrendingDown : Minus;
          return (
            <div
              key={t.label}
              className="rounded-xl border px-3 py-2.5"
              style={{ borderColor: `${c}26`, background: `${c}0F` }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-fdc-grey">{t.label}</span>
                <Icon size={14} strokeWidth={2.6} style={{ color: c }} />
              </div>
              <div className="tnum mt-1 text-[20px] font-extrabold leading-none" style={{ color: c }}>
                {t.display}
              </div>
              <div className="mt-1 text-[10.5px] leading-tight text-fdc-grey">{t.hint}</div>
            </div>
          );
        })}
      </div>
      {f?.marketCap != null && (
        <p className="mt-2 text-[11.5px] leading-snug text-fdc-grey">
          Company size ≈ <span className="tnum font-semibold text-fdc-slate">₹{num(f.marketCap)} Cr</span> market value.
        </p>
      )}
    </div>
  );
}

function dirOf(v: number | null | undefined): 'up' | 'down' | null {
  if (v == null || !isFinite(v)) return null;
  return v >= 0 ? 'up' : 'down';
}

// Sector-aware profitability tile: ROE for banks/insurers (where a "net margin"
// misleads), net margin for everyone else.
function profitabilityTile(f: FundamentalsRow | null | undefined): Tile {
  const p = f?.profitability;
  const label = p?.label ?? 'Net margin';
  const value = p?.value ?? f?.netMarginPct ?? null;
  const hint = label === 'Return on equity' ? 'profit per ₹ of owners’ money' : 'profit per ₹ of sales';
  return { label, hint, value, display: pct(value, 1), dir: dirOf(value) };
}
