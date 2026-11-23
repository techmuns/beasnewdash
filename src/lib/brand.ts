// Brand kit + the one-colour-per-company map reused across every chart & tile.
// Mirrors scripts/lib/config.mjs for key/name/sector.

export const UI = {
  green: '#00973D',
  greenLight: '#009846',
  greenLighter: '#00A65B',
  greenDark: '#00612D',
  gold: '#FFBF00',
  goldDark: '#EFAE0E',
  orange: '#F36D06',
  red: '#D91701',
  blue: '#2E7CE4',
  purple: '#8E44AD',
  ink: '#161616',
  slate: '#343434',
  grey: '#707070',
  light: '#CECECE',
  offwhite: '#F6F6F6',
} as const;

export interface Company {
  key: string;
  name: string;
  short: string;
  sector: string;
  color: string;
  soft: string;
}

// Five distinct, colourful-but-graded hues — one follows each company everywhere.
export const COMPANIES: Company[] = [
  { key: 'ICICIBANK', name: 'ICICI Bank', short: 'ICICI', sector: 'Banking', color: '#F36D06', soft: '#FDEEE0' },
  { key: 'ENTERO', name: 'Entero Health', short: 'Entero', sector: 'Healthcare Distribution', color: '#00A65B', soft: '#E3F5EC' },
  { key: 'SBFC', name: 'SBFC Finance', short: 'SBFC', sector: 'NBFC / Finance', color: '#2E7CE4', soft: '#E6EFFC' },
  { key: 'E2E', name: 'E2E Networks', short: 'E2E', sector: 'Technology / Cloud', color: '#8E44AD', soft: '#F2E8F7' },
  { key: 'HDFCLIFE', name: 'HDFC Life', short: 'HDFC Life', sector: 'Insurance', color: '#D91701', soft: '#FBE5E2' },
];

export const COMPANY_BY_KEY: Record<string, Company> = Object.fromEntries(
  COMPANIES.map((c) => [c.key, c])
);

export function companyColor(key: string): string {
  return COMPANY_BY_KEY[key]?.color ?? UI.grey;
}

/** rgba() from a hex + alpha. */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Lighten (amt>0) / darken (amt<0) a hex colour by a factor in −1..1. */
export function shade(hex: string, amt: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const mix = (c: number) => (amt >= 0 ? Math.round(c + (255 - c) * amt) : Math.round(c * (1 + amt)));
  const to2 = (c: number) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0');
  return `#${to2(mix(r))}${to2(mix(g))}${to2(mix(b))}`;
}
