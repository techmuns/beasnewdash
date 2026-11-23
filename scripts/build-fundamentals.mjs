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
      const basics = {
        sector: c.sector,
        marketCap: parseMarketCap(html),
        revenueGrowthPct: parseCompounded(html, 'Compounded Sales Growth'),
        profitGrowthPct: parseCompounded(html, 'Compounded Profit Growth'),
        netMarginPct: parseNetMargin(html),
      };
      out.tickers[c.key] = basics;
      console.log(
        `  ${c.key.padEnd(10)} mktCap=${fmt(basics.marketCap)}Cr  rev=${fmt(basics.revenueGrowthPct)}%  ` +
          `profit=${fmt(basics.profitGrowthPct)}%  netMargin=${fmt(basics.netMarginPct)}%`
      );
    } catch (err) {
      // Keep previous values for this company if we have them.
      if (!out.tickers[c.key]) out.tickers[c.key] = { sector: c.sector, marketCap: null, revenueGrowthPct: null, profitGrowthPct: null, netMarginPct: null };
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
