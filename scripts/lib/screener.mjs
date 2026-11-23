// Shared screener.in parsing helpers (quarterly results + key ratios).
// screener renders uniform quarterly tables for every sector, which makes it the
// cleanest layperson source for revenue & net profit per quarter.
import { sleep } from './config.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function fetchUrl(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
      if (r.status === 200) {
        const t = await r.text();
        if (t.length > 2000 && /company/i.test(t)) return t;
      }
    } catch {
      /* retry */
    }
    await sleep(400);
  }
  return null;
}

export async function fetchScreenerHtml(symbol) {
  return (
    (await fetchUrl(`https://www.screener.in/company/${symbol}/consolidated/`)) ||
    (await fetchUrl(`https://www.screener.in/company/${symbol}/`))
  );
}

/**
 * Quarters from whichever of the consolidated / standalone pages is FRESHER —
 * some companies (e.g. standalone-only NBFCs) have a stale consolidated table.
 * Returns { quarters, basis } where basis is 'Consolidated' | 'Standalone'.
 */
export async function fetchBestQuarters(symbol) {
  const con = await fetchUrl(`https://www.screener.in/company/${symbol}/consolidated/`);
  const std = await fetchUrl(`https://www.screener.in/company/${symbol}/`);
  const options = [
    { basis: 'Consolidated', quarters: con ? extractQuarters(con) : [] },
    { basis: 'Standalone', quarters: std ? extractQuarters(std) : [] },
  ].filter((o) => o.quarters.length);
  if (!options.length) return { quarters: [], basis: null };
  // prefer the fresher latest quarter, then the longer table
  options.sort((a, b) => {
    const la = a.quarters[a.quarters.length - 1].endDate;
    const lb = b.quarters[b.quarters.length - 1].endDate;
    if (la !== lb) return lb < la ? -1 : 1;
    return b.quarters.length - a.quarters.length;
  });
  return options[0];
}

export function num(s) {
  if (s == null) return null;
  const str = String(s).replace(/,/g, '').trim();
  if (!str || str === '-') return null;
  const n = Number(str);
  return Number.isFinite(n) ? n : null;
}

/** Slice a screener `<section id="...">` block. */
export function sliceSection(html, id) {
  const i = html.indexOf(`id="${id}"`);
  if (i < 0) return '';
  const end = html.indexOf('</section>', i);
  return html.slice(i, end > i ? end : i + 20000);
}

/** The numeric value cells of a screener data row located by an anchor substring. */
export function rowValues(sectionHtml, anchorSource) {
  const re = new RegExp(anchorSource + '[\\s\\S]*?</tr>', 'i');
  const m = sectionHtml.match(re);
  if (!m) return [];
  return [...m[0].matchAll(/<td class="">\s*(-?[\d,]+(?:\.\d+)?)\s*<\/td>/g)]
    .map((x) => num(x[1]))
    .filter((v) => v != null);
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "Sep 2026" -> { label, endDate: "2026-09-30" }. */
export function parseQuarterLabel(label) {
  const m = /^([A-Za-z]{3})\s+(\d{4})$/.exec(String(label).trim());
  if (!m) return null;
  const mon = MONTHS[m[1].toLowerCase()];
  if (!mon) return null;
  const y = Number(m[2]);
  const lastDay = new Date(Date.UTC(y, mon, 0)).getUTCDate();
  return { label: `${m[1]} ${m[2]}`, endDate: `${y}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` };
}

/**
 * Extract the quarterly results table: aligned arrays of quarter labels, sales
 * (top line) and net profit. Banks/financials expose "Revenue" via the same
 * sales-growth toggle, so one anchor covers every sector.
 * Returns [{ label, endDate, revenue, netProfit }] oldest-first.
 */
export function extractQuarters(html) {
  const sec = sliceSection(html, 'quarters');
  if (!sec) return [];
  const thead = sec.slice(0, sec.indexOf('</thead>') + 8);
  const labels = [...thead.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim())
    .filter((t) => /^[A-Za-z]{3}\s+\d{4}$/.test(t));
  const sales = rowValues(sec, 'toggleSalesGrowth');
  const netProfit = rowValues(sec, "showSchedule\\('Net Profit',\\s*'quarters'");
  const n = Math.min(labels.length, sales.length || labels.length, netProfit.length || labels.length);
  const out = [];
  // align from the RIGHT (most recent) so a leading mismatch never shifts periods
  for (let k = 0; k < n; k++) {
    const li = labels.length - n + k;
    const si = sales.length - n + k;
    const pi = netProfit.length - n + k;
    const q = parseQuarterLabel(labels[li]);
    if (!q) continue;
    out.push({
      label: q.label,
      endDate: q.endDate,
      revenue: sales[si] ?? null,
      netProfit: netProfit[pi] ?? null,
    });
  }
  return out;
}

/** A labelled key ratio from screener's top ratio list, e.g. "ROE", "ROCE". */
export function topRatio(html, name) {
  const re = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]{0,260}?<span class="number">\\s*(-?[\\d,]+(?:\\.\\d+)?)\\s*</span>', 'i');
  const m = html.match(re);
  return m ? num(m[1]) : null;
}
