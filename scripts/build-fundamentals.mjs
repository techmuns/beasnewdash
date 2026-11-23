#!/usr/bin/env node
// build-fundamentals.mjs -> public/data/fundamentals.json
//
// Minimal "is the business good?" basics per company, scraped from the public
// screener.in company page: market cap, compounded revenue growth, compounded
// profit growth, and net profit margin. Deliberately resilient — any field
// that can't be parsed becomes null and the run still succeeds. If an entire
// company page fails, we keep whatever we had before for that company.

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANIES, sleep } from './lib/config.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/fundamentals.json');

const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Banks / NBFCs / insurers: "net margin" is misleading, so these show ROE instead.
const FINANCIAL = new Set(['ICICIBANK', 'SBFC', 'HDFCLIFE']);

run().catch((err) => {
  console.error('Fatal:', err.stack || err.message);
  process.exit(1);
});

async function run() {
  const prev = loadExisting();
  const out = {
    generatedAt: new Date().toISOString(),
    source: 'screener.in (public company pages)',
    tickers: { ...(prev?.tickers || {}) },
  };

  console.log('Fetching fundamentals from screener.in...');
  for (const c of COMPANIES) {
    try {
      const html = await fetchCompany(c.nse);
      if (!html) throw new Error('no page');
      const financial = FINANCIAL.has(c.key);
      const netMarginPct = parseNetMargin(html);
      const roePct = parseRoe(html);
      // Revenue growth: prefer screener's compounded figure; fall back to a
      // simple latest-vs-prior annual sales computation (fills gaps like E2E).
      const revenueGrowthPct = parseCompounded(html, 'Compounded Sales Growth') ?? annualSalesGrowth(html);
      // For banks/insurers/NBFCs a "net margin" misleads a layperson, so the
      // headline health metric is Return on Equity instead; everyone else shows
      // net margin. Both raw numbers are kept for transparency.
      const profitability = financial
        ? { label: 'Return on equity', value: roePct, basis: 'ROE' }
        : { label: 'Net margin', value: netMarginPct, basis: 'net-margin' };
      const basics = {
        sector: c.sector,
        sectorKind: financial ? 'financial' : 'other',
        marketCap: parseMarketCap(html),
        revenueGrowthPct,
        profitGrowthPct: parseCompounded(html, 'Compounded Profit Growth'),
        netMarginPct,
        roePct,
        profitability,
      };
      out.tickers[c.key] = basics;
      console.log(
        `  ${c.key.padEnd(10)} mktCap=${fmt(basics.marketCap)}Cr  rev=${fmt(basics.revenueGrowthPct)}%  ` +
          `profit=${fmt(basics.profitGrowthPct)}%  ${profitability.label}=${fmt(profitability.value)}%`
      );
    } catch (err) {
      // Keep previous values for this company if we have them.
      if (!out.tickers[c.key]) {
        const financial = FINANCIAL.has(c.key);
        out.tickers[c.key] = {
          sector: c.sector,
          sectorKind: financial ? 'financial' : 'other',
          marketCap: null,
          revenueGrowthPct: null,
          profitGrowthPct: null,
          netMarginPct: null,
          roePct: null,
          profitability: { label: financial ? 'Return on equity' : 'Net margin', value: null, basis: financial ? 'ROE' : 'net-margin' },
        };
      }
      console.log(`  ${c.key.padEnd(10)} FAIL ${err.message} (keeping previous)`);
    }
    await sleep(600);
  }

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + '\n');
  console.log(`\n-> ${OUT_PATH}`);
}

async function fetchCompany(symbol) {
  const urls = [
    `https://www.screener.in/company/${symbol}/consolidated/`,
    `https://www.screener.in/company/${symbol}/`,
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
      if (r.status !== 200) continue;
      const t = await r.text();
      if (t.length > 2000 && /company/i.test(t)) return t;
    } catch {
      /* try next */
    }
  }
  return null;
}

// "Market Cap" appears first in the top ratio list, with the ₹ crore amount in
// the next <span class="number"> element, e.g. <span class="number">11,55,048</span>.
function parseMarketCap(html) {
  const idx = html.search(/Market Cap/i);
  if (idx < 0) return null;
  const after = html.slice(idx, idx + 400);
  const m = after.match(/<span class="number">\s*([\d,]+(?:\.\d+)?)\s*<\/span>/i);
  return m ? num(m[1]) : null;
}

// Return on Equity from screener's top ratio list. Matches the "ROE" label then
// the next <span class="number"> value, taking care not to catch "ROCE".
function parseRoe(html) {
  const idx = html.search(/>\s*ROE\s*</i);
  if (idx < 0) return null;
  const after = html.slice(idx, idx + 320);
  const m = after.match(/<span class="number">\s*(-?[\d,]+(?:\.\d+)?)\s*<\/span>/i);
  return m ? num(m[1]) : null;
}

// Fallback revenue growth: latest vs prior ANNUAL top line from the P&L, used
// when screener has no compounded figure (e.g. recently listed companies).
function annualSalesGrowth(html) {
  const sec = sliceProfitLoss(html);
  const vals = [...sec.matchAll(/toggleSalesGrowth[\s\S]*?<\/tr>/gi)]
    .flatMap((m) => [...m[0].matchAll(/<td class="">\s*(-?[\d,]+(?:\.\d+)?)\s*<\/td>/g)].map((x) => num(x[1])))
    .filter((v) => v != null);
  if (vals.length < 2) return null;
  const prior = vals[vals.length - 2];
  const latest = vals[vals.length - 1];
  if (prior == null || prior <= 0 || latest == null) return null;
  return round(((latest - prior) / prior) * 100, 0);
}

// Compounded growth mini-tables list "3 Years:" / "5 Years:" / "TTM:" rows.
// Prefer 3-year, then TTM, then 5-year.
function parseCompounded(html, heading) {
  const idx = html.indexOf(heading);
  if (idx < 0) return null;
  const block = html.slice(idx, idx + 700);
  const grab = (label) => {
    const re = new RegExp(label + '\\s*:?\\s*<[^>]*>\\s*(-?[\\d.]+)\\s*%', 'i');
    const m = block.match(re);
    if (m) return num(m[1]);
    // fallback: label then a percent anywhere nearby
    const re2 = new RegExp(label + '[\\s\\S]{0,60}?(-?[\\d.]+)\\s*%', 'i');
    const m2 = block.match(re2);
    return m2 ? num(m2[1]) : null;
  };
  return grab('3 Years') ?? grab('TTM') ?? grab('5 Years') ?? grab('10 Years');
}

// Net profit margin from the annual P&L: latest Net Profit / latest top line.
// Work inside the #profit-loss section only, so we don't accidentally pair an
// annual profit with a quarterly top line. The top line is the toggleSalesGrowth
// row ("Sales" for most, "Revenue" for banks/financials); Net Profit is a
// showSchedule('Net Profit','profit-loss') row. Returns null if either is
// missing (e.g. financials where a simple net margin isn't meaningful).
function parseNetMargin(html) {
  const sec = sliceProfitLoss(html);
  const sales = rowLastByAnchor(sec, /toggleSalesGrowth/i);
  const profit = rowLastByAnchor(sec, /showSchedule\('Net Profit'/i);
  if (sales == null || profit == null || sales === 0) return null;
  return round((profit / sales) * 100, 1);
}

function sliceProfitLoss(html) {
  const i = html.indexOf('id="profit-loss"');
  if (i < 0) return html;
  const end = html.indexOf('</section>', i);
  return html.slice(i, end > i ? end : i + 12000);
}

// Grab the P&L row that starts at `anchor` and return the value in its LAST
// <td> column (most recent period / TTM).
function rowLastByAnchor(html, anchor) {
  const re = new RegExp(anchor.source + '[\\s\\S]*?</tr>', anchor.flags);
  const m = html.match(re);
  if (!m) return null;
  const nums = [...m[0].matchAll(/<td class="">\s*(-?[\d,]+(?:\.\d+)?)\s*<\/td>/g)].map((x) => num(x[1]));
  const vals = nums.filter((v) => v != null);
  return vals.length ? vals[vals.length - 1] : null;
}

function num(s) {
  const n = Number(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}
function round(n, d = 1) {
  if (n == null || !Number.isFinite(n)) return null;
  const m = Math.pow(10, d);
  return Math.round(n * m) / m;
}
function fmt(v) {
  return v == null ? '—' : String(v);
}
function loadExisting() {
  if (!existsSync(OUT_PATH)) return null;
  try {
    return JSON.parse(readFileSync(OUT_PATH, 'utf8'));
  } catch {
    return null;
  }
}
