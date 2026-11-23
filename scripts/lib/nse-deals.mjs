// NSE bulk & block deals — public historicalOR CSV export.
// Endpoint (adapted from Glow-Central-Research scripts/lib/exchange-deals.mjs):
//   https://www.nseindia.com/api/historicalOR/bulk-block-short-deals
//     ?optionType=bulk_deals|block_deals&from=DD-MM-YYYY&to=DD-MM-YYYY&csv=true
// From a datacenter IP the plain browser headers below are accepted (the homepage
// 403s but this archive API does not), so no cookie priming is required.
import { sleep } from './config.mjs';

export const NSE_HEADERS = {
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  accept: 'application/json, text/csv, */*',
  'accept-language': 'en-US,en;q=0.9',
  referer: 'https://www.nseindia.com/report-detail/display-bulk-and-block-deals',
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** YYYY-MM-DD -> DD-MM-YYYY (the API's query format). */
export function toApiDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

/** "08-OCT-2026" -> "2026-10-08". Returns null on an unexpected format. */
export function fromNseDate(s) {
  const m = /^(\d{2})-([A-Z]{3})-(\d{4})$/.exec(String(s).trim().toUpperCase());
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2]);
  if (mon < 0) return null;
  return `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1]}`;
}

/** Minimal RFC-4180 CSV parser (handles quoted fields + embedded commas). */
export function csvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(field.trim());
      field = '';
      if (c === '\n') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (c !== '\r') field += c;
  }
  if (field || row.length) {
    row.push(field.trim());
    if (row.some(Boolean)) rows.push(row);
  }
  return rows;
}

const numeric = (s) => {
  const str = String(s).replace(/,/g, '').trim();
  return /^-?\d+(?:\.\d+)?$/.test(str) ? Number(str) : null;
};

/**
 * Fetch one bulk/block deals CSV slice. `kind` is 'bulk' | 'block'. Returns the
 * raw CSV text, or null on any failure (caller retries the slice / keeps prior).
 */
export async function fetchDealsCSV(kind, fromIso, toIso) {
  const url =
    `https://www.nseindia.com/api/historicalOR/bulk-block-short-deals` +
    `?optionType=${kind}_deals&from=${toApiDate(fromIso)}&to=${toApiDate(toIso)}&csv=true`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: NSE_HEADERS, signal: AbortSignal.timeout(30000) });
      if (r.status !== 200) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      const text = await r.text();
      if (/Symbol/i.test(text)) return text;
    } catch {
      await sleep(600 * (attempt + 1));
    }
  }
  return null;
}

/**
 * Parse a bulk/block CSV, keeping only the wanted NSE symbols. Columns (header,
 * trimmed): Date, Symbol, Security Name, Client Name, Buy / Sell,
 * Quantity Traded, Trade Price / Wght. Avg. Price, Remarks.
 * Returns [{ date, symbol, clientName, side, quantity, price, dealType }].
 */
export function parseDealsCSV(text, kind, wantedSymbols) {
  const rows = csvRows(text);
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  const col = (name) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const di = col('Date');
  const si = col('Symbol');
  const ci = col('Client Name');
  const bi = col('Buy / Sell');
  const qi = col('Quantity Traded');
  const pi = col('Trade Price / Wght. Avg. Price');
  if (di < 0 || si < 0 || bi < 0) return [];
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const sym = String(cells[si] || '').trim().toUpperCase();
    if (!wantedSymbols.has(sym)) continue;
    const date = fromNseDate(cells[di]);
    if (!date) continue;
    const sideRaw = String(cells[bi] || '').trim().toUpperCase();
    const side = sideRaw.startsWith('B') ? 'BUY' : sideRaw.startsWith('S') ? 'SELL' : null;
    out.push({
      date,
      symbol: sym,
      clientName: String(cells[ci] || '').trim() || null,
      side,
      quantity: numeric(cells[qi]),
      price: numeric(cells[pi]),
      dealType: kind,
    });
  }
  return out;
}
