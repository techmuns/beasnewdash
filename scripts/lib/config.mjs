// The 5 companies this dashboard tracks. One canonical source of truth for the
// Node scrapers; the frontend mirrors key/name/sector/colour in src/lib/brand.ts.
//
// key    — stable id used as the JSON object key and the frontend company id
// nse    — NSE trading symbol (also the SYMBOL in sec_bhavdata_full, EQ series)
// yahoo  — Yahoo Finance symbol for the v8 chart API
// sector — plain-English sector label
export const COMPANIES = [
  { key: 'ICICIBANK', name: 'ICICI Bank', nse: 'ICICIBANK', yahoo: 'ICICIBANK.NS', sector: 'Banking' },
  { key: 'ENTERO', name: 'Entero Health', nse: 'ENTERO', yahoo: 'ENTERO.NS', sector: 'Healthcare Distribution' },
  { key: 'SBFC', name: 'SBFC Finance', nse: 'SBFC', yahoo: 'SBFC.NS', sector: 'NBFC / Finance' },
  { key: 'E2E', name: 'E2E Networks', nse: 'E2E', yahoo: 'E2E.NS', sector: 'Technology / Cloud' },
  { key: 'HDFCLIFE', name: 'HDFC Life', nse: 'HDFCLIFE', yahoo: 'HDFCLIFE.NS', sector: 'Insurance' },
];

// Map NSE symbol -> company key (bhavcopy is keyed by NSE symbol).
export const NSE_TO_KEY = Object.fromEntries(COMPANIES.map((c) => [c.nse, c.key]));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
