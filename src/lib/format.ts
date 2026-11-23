// Plain-language Indian-style number & date formatting. No jargon.

const CR = 1e7; // crore
const L = 1e5; // lakh

/** Indian digit grouping, e.g. 12,34,567. */
export function num(n: number | null | undefined, decimals = 0): string {
  if (n == null || !isFinite(n)) return '—';
  return n.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Percentage like 65.7% */
export function pct(n: number | null | undefined, decimals = 1): string {
  if (n == null || !isFinite(n)) return '—';
  return `${n.toFixed(decimals)}%`;
}

/** A share price: ₹1,607.90 (2dp under ₹1000, else 1dp). */
export function priceInr(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  const dp = Math.abs(n) >= 1000 ? 1 : 2;
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
}

/** Compact share count: 1.80 Cr / 77.7 L / 4.2K / 930. */
export function compactShares(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= CR) return `${sign}${(abs / CR).toFixed(2)} Cr`;
  if (abs >= L) return `${sign}${(abs / L).toFixed(1)} L`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

/** Compact axis label for share counts (fewer decimals for a clean axis). */
export function compactSharesAxis(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '';
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs >= CR) return `${(abs / CR).toFixed(abs / CR >= 10 ? 0 : 1)}Cr`;
  if (abs >= L) return `${Math.round(abs / L)}L`;
  if (abs >= 1000) return `${Math.round(abs / 1000)}K`;
  return `${Math.round(abs)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-23" → "23 Nov 2026" (full, for tooltips). */
export function dateLabel(d: string): string {
  if (!d) return '—';
  const [y, m, day] = d.split('-').map((x) => parseInt(x, 10));
  if (!y || !m || !day) return d;
  return `${day} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-11-23" → "Nov '26" (compact axis). */
export function monthAxis(d: string): string {
  if (!d) return '';
  const [y, m] = d.split('-').map((x) => parseInt(x, 10));
  if (!y || !m) return d;
  return `${MONTHS[m - 1]} '${String(y).slice(2)}`;
}

/** "2026-11-23" → "23 Nov" (compact day axis for short windows). */
export function dayAxis(d: string): string {
  if (!d) return '';
  const [, m, day] = d.split('-').map((x) => parseInt(x, 10));
  if (!m || !day) return d;
  return `${day} ${MONTHS[m - 1]}`;
}

/** Relative freshness: "today", "yesterday", "3 days ago". */
export function sinceLabel(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return '—';
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}
