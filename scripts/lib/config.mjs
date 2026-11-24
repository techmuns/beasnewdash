// The 5 companies this dashboard tracks. One canonical source of truth for the
// Node scrapers; the frontend mirrors key/name/sector/colour in src/lib/brand.ts.
//
// key    — stable id used as the JSON object key and the frontend company id
// nse    — NSE trading symbol (also the SYMBOL in sec_bhavdata_full, EQ series)
// yahoo  — Yahoo Finance symbol for the v8 chart API
// sector — plain-English sector label
export const COMPANIES = [
  // `search` — the exact phrase used for whole-web / news searches in the Big
  // Moves explainer (a precise, unambiguous company name; may differ from `name`).
  { key: 'ICICIBANK', name: 'ICICI Bank', nse: 'ICICIBANK', yahoo: 'ICICIBANK.NS', sector: 'Banking', search: 'ICICI Bank' },
  { key: 'ENTERO', name: 'Entero Health', nse: 'ENTERO', yahoo: 'ENTERO.NS', sector: 'Healthcare Distribution', search: 'Entero Healthcare' },
  { key: 'SBFC', name: 'SBFC Finance', nse: 'SBFC', yahoo: 'SBFC.NS', sector: 'NBFC / Finance', search: 'SBFC Finance' },
  { key: 'E2E', name: 'E2E Networks', nse: 'E2E', yahoo: 'E2E.NS', sector: 'Technology / Cloud', search: 'E2E Networks' },
  { key: 'HDFCLIFE', name: 'HDFC Life', nse: 'HDFCLIFE', yahoo: 'HDFCLIFE.NS', sector: 'Insurance', search: 'HDFC Life' },
];

// Map NSE symbol -> company key (bhavcopy is keyed by NSE symbol).
export const NSE_TO_KEY = Object.fromEntries(COMPANIES.map((c) => [c.nse, c.key]));

// Sector baskets for the "which sector reacts more" comparison. `core` is the
// original starred company (the only deep-dive names); the rest are liquid PEERS
// used ONLY to compute sector aggregates server-side — they are NEVER added to
// the company switcher and their raw histories are never shipped to the browser.
// One colour per sector, reused across the Sectors view.
export const SECTORS = {
  Banking: {
    color: '#2E7CE4',
    members: [
      { nse: 'ICICIBANK', yahoo: 'ICICIBANK.NS', name: 'ICICI Bank', core: true },
      { nse: 'HDFCBANK', yahoo: 'HDFCBANK.NS', name: 'HDFC Bank', core: false },
      { nse: 'SBIN', yahoo: 'SBIN.NS', name: 'State Bank of India', core: false },
      { nse: 'AXISBANK', yahoo: 'AXISBANK.NS', name: 'Axis Bank', core: false },
      { nse: 'KOTAKBANK', yahoo: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank', core: false },
    ],
  },
  Insurance: {
    color: '#8E44AD',
    members: [
      { nse: 'HDFCLIFE', yahoo: 'HDFCLIFE.NS', name: 'HDFC Life', core: true },
      { nse: 'SBILIFE', yahoo: 'SBILIFE.NS', name: 'SBI Life', core: false },
      { nse: 'ICICIGI', yahoo: 'ICICIGI.NS', name: 'ICICI Lombard', core: false },
      { nse: 'ICICIPRULI', yahoo: 'ICICIPRULI.NS', name: 'ICICI Pru Life', core: false },
      { nse: 'LICI', yahoo: 'LICI.NS', name: 'LIC', core: false },
    ],
  },
  'NBFC / Finance': {
    color: '#F36D06',
    members: [
      { nse: 'SBFC', yahoo: 'SBFC.NS', name: 'SBFC Finance', core: true },
      { nse: 'BAJFINANCE', yahoo: 'BAJFINANCE.NS', name: 'Bajaj Finance', core: false },
      { nse: 'CHOLAFIN', yahoo: 'CHOLAFIN.NS', name: 'Cholamandalam', core: false },
      { nse: 'SHRIRAMFIN', yahoo: 'SHRIRAMFIN.NS', name: 'Shriram Finance', core: false },
      { nse: 'MANAPPURAM', yahoo: 'MANAPPURAM.NS', name: 'Manappuram Finance', core: false },
    ],
  },
  Healthcare: {
    color: '#00A65B',
    members: [
      { nse: 'ENTERO', yahoo: 'ENTERO.NS', name: 'Entero Health', core: true },
      { nse: 'APOLLOHOSP', yahoo: 'APOLLOHOSP.NS', name: 'Apollo Hospitals', core: false },
      { nse: 'MAXHEALTH', yahoo: 'MAXHEALTH.NS', name: 'Max Healthcare', core: false },
      { nse: 'FORTIS', yahoo: 'FORTIS.NS', name: 'Fortis Healthcare', core: false },
      { nse: 'MEDPLUS', yahoo: 'MEDPLUS.NS', name: 'MedPlus Health', core: false },
    ],
  },
  'Technology / Cloud': {
    color: '#0EA5B5',
    members: [
      { nse: 'E2E', yahoo: 'E2E.NS', name: 'E2E Networks', core: true },
      { nse: 'NETWEB', yahoo: 'NETWEB.NS', name: 'Netweb Technologies', core: false },
      { nse: 'TCS', yahoo: 'TCS.NS', name: 'TCS', core: false },
      { nse: 'INFY', yahoo: 'INFY.NS', name: 'Infosys', core: false },
      { nse: 'HCLTECH', yahoo: 'HCLTECH.NS', name: 'HCL Technologies', core: false },
    ],
  },
};

export const SECTOR_COLORS = Object.fromEntries(Object.entries(SECTORS).map(([k, v]) => [k, v.color]));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
