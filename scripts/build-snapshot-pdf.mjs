// Builds a colourful, table-heavy, print-quality one-company SNAPSHOT as PDF
// (and a shareable HTML twin) from the committed public/data/*.json — nothing
// is fetched, so it mirrors exactly what the live dashboard shows.
//
//   node scripts/build-snapshot-pdf.mjs            # default: ENTERO
//   node scripts/build-snapshot-pdf.mjs ENTERO ICICIBANK   # one or more
//   node scripts/build-snapshot-pdf.mjs ALL        # all five
//
// Output: public/snapshots/<TICKER>.pdf  +  public/snapshots/<TICKER>.html
//
// It re-implements the small bits of src/lib logic (delivery verdict, volatility
// score, formatting) so the snapshot reads identically to the app, with no build
// step and no dependency beyond the pre-installed Playwright chromium.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

// Playwright is installed globally in this environment; a bare ESM import can't
// see it, but the CommonJS resolver (which honours the global module path) can.
const require = createRequire(import.meta.url);

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DATA = join(ROOT, 'public', 'data');
const OUT = join(ROOT, 'public', 'snapshots');

/* ------------------------------------------------------------------ data --- */
const readJson = (f) => {
  try { return JSON.parse(readFileSync(join(DATA, f), 'utf8')); }
  catch { return null; }
};
const D = {
  history: readJson('history.json'),
  fundamentals: readJson('fundamentals.json'),
  metadata: readJson('metadata.json'),
  deals: readJson('deals.json'),
  results: readJson('results.json'),
  events: readJson('events.json'),
  brokers: readJson('brokers.json'),
  vix: readJson('vix.json'),
  bigMoves: readJson('big-moves.json'),
  sectors: readJson('sectors.json'),
};

/* --------------------------------------------------------------- palette --- */
const UI = {
  green: '#00973D', greenLighter: '#00A65B', greenDark: '#00612D',
  gold: '#FFBF00', goldDark: '#EFAE0E', orange: '#F36D06', red: '#D91701',
  blue: '#2E7CE4', purple: '#8E44AD', ink: '#161616', slate: '#343434',
  grey: '#707070', light: '#CECECE', offwhite: '#F6F6F6',
};
const COMPANIES = {
  ICICIBANK: { name: 'ICICI Bank', short: 'ICICI', sector: 'Banking', color: '#F36D06', soft: '#FDEEE0' },
  ENTERO: { name: 'Entero Health', short: 'Entero', sector: 'Healthcare Distribution', color: '#00A65B', soft: '#E3F5EC' },
  SBFC: { name: 'SBFC Finance', short: 'SBFC', sector: 'NBFC / Finance', color: '#2E7CE4', soft: '#E6EFFC' },
  E2E: { name: 'E2E Networks', short: 'E2E', sector: 'Technology / Cloud', color: '#8E44AD', soft: '#F2E8F7' },
  HDFCLIFE: { name: 'HDFC Life', short: 'HDFC Life', sector: 'Insurance', color: '#D91701', soft: '#FBE5E2' },
};
const ORDER = ['ICICIBANK', 'ENTERO', 'SBFC', 'E2E', 'HDFCLIFE'];

const withAlpha = (hex, a) => {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};
const shade = (hex, amt) => {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  const mix = (c) => (amt >= 0 ? Math.round(c + (255 - c) * amt) : Math.round(c * (1 + amt)));
  const to2 = (c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0');
  return `#${to2(mix(r))}${to2(mix(g))}${to2(mix(b))}`;
};

/* ------------------------------------------------------------- formatting -- */
const num = (n, d = 0) => (n == null || !isFinite(n) ? '—' : n.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (n, d = 1) => (n == null || !isFinite(n) ? '—' : `${n.toFixed(d)}%`);
const signPct = (n, d = 1) => (n == null || !isFinite(n) ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(d)}%`);
const priceInr = (n) => { if (n == null || !isFinite(n)) return '—'; const dp = Math.abs(n) >= 1000 ? 1 : 2; return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`; };
const CR = 1e7, LK = 1e5;
const compactShares = (n) => { if (n == null || !isFinite(n)) return '—'; const a = Math.abs(n), s = n < 0 ? '-' : ''; if (a >= CR) return `${s}${(a / CR).toFixed(2)} Cr`; if (a >= LK) return `${s}${(a / LK).toFixed(1)} L`; if (a >= 1000) return `${s}${(a / 1000).toFixed(1)}K`; return `${s}${Math.round(a)}`; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateLabel = (d) => { if (!d) return '—'; const [y, m, day] = d.split('-').map((x) => parseInt(x, 10)); return !y || !m || !day ? d : `${day} ${MONTHS[m - 1]} ${y}`; };
const dayMon = (d) => { if (!d) return '—'; const [, m, day] = d.split('-').map((x) => parseInt(x, 10)); return `${day} ${MONTHS[m - 1]}`; };
const monthAxis = (d) => { const [y, m] = d.split('-').map((x) => parseInt(x, 10)); return `${MONTHS[m - 1]} '${String(y).slice(2)}`; };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sinceLabel = (iso) => { const t = new Date(iso).getTime(); if (!isFinite(t)) return '—'; const days = Math.floor((Date.now() - t) / 86400000); if (days <= 0) return 'today'; if (days === 1) return 'yesterday'; if (days < 7) return `${days} days ago`; if (days < 30) return `${Math.floor(days / 7)}w ago`; return `${Math.floor(days / 30)}mo ago`; };

/* ----------------------------------------------------------- app logic ----- */
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const pctRange = (v, lo, hi) => clamp01((v - lo) / (hi - lo)) * 100;

function spikeRatios(volume) {
  return volume.map((v, i) => {
    if (v == null) return null;
    const prev = [];
    for (let j = i - 1; j >= 0 && prev.length < 20; j--) if (volume[j] != null) prev.push(volume[j]);
    if (prev.length < 5) return null;
    const a = prev.reduce((x, y) => x + y, 0) / prev.length;
    return a > 0 ? v / a : null;
  });
}
function buildWindow(series, days) {
  const ratios = spikeRatios(series.volume);
  const n = series.dates.length, start = Math.max(0, n - days), out = [];
  for (let i = start; i < n; i++) out.push({ date: series.dates[i], volume: series.volume[i] ?? null, deliveryPct: series.deliveryPct[i] ?? null, close: series.close[i] ?? null, spikeRatio: ratios[i] ?? null });
  return out;
}
function deliveryBadge(deliveryPct, windowLabel) {
  const vals = deliveryPct.filter((v) => v != null);
  if (vals.length < 4) return { label: 'Not enough data', detail: `Not enough delivery readings in ${windowLabel} yet.`, color: UI.grey, recent: null, older: null, diff: null, overall: null };
  const mid = Math.floor(vals.length / 2);
  const older = avg(vals.slice(0, mid)), recent = avg(vals.slice(mid)), overall = avg(vals), diff = recent - older;
  const r0 = Math.round, up = diff >= 1.5, down = diff <= -1.5, high = overall >= 55, low = overall < 38;
  let label, color, tail;
  if (high && up) { label = 'Buyers accumulating'; color = UI.green; tail = 'real buyers are slowly accumulating'; }
  else if (up) { label = 'More holding than before'; color = UI.greenLighter; tail = 'more of the volume is being kept than before'; }
  else if (low && down) { label = 'Mostly day-trading'; color = UI.red; tail = 'most shares are traded the same day, not kept'; }
  else if (down) { label = 'Holding is easing'; color = UI.orange; tail = 'fewer are holding than before'; }
  else if (high) { label = 'Steadily held'; color = UI.green; tail = 'a steady base of investors keeping the stock'; }
  else if (low) { label = 'Mostly day-trading'; color = UI.goldDark; tail = 'most of the volume is same-day trading'; }
  else { label = 'A mix of holders and traders'; color = UI.goldDark; tail = 'a steady mix of holders and short-term traders'; }
  const movement = up ? `drifted up from ${r0(older)}% to ${r0(recent)}%` : down ? `slipped from ${r0(older)}% to ${r0(recent)}%` : `held steady around ${r0(overall)}%`;
  return { label, detail: `Over ${windowLabel}, delivery has ${movement} — ${tail}.`, color, recent: Math.round(recent * 10) / 10, older: Math.round(older * 10) / 10, diff: Math.round(diff * 10) / 10, overall: Math.round(overall * 10) / 10 };
}
function windowStats(points) {
  const dels = points.map((p) => p.deliveryPct).filter((v) => v != null);
  const vols = points.map((p) => p.volume).filter((v) => v != null);
  const spikeCount = points.filter((p) => p.spikeRatio != null && p.spikeRatio >= 2).length;
  const last = points[points.length - 1] ?? null;
  return { latestClose: last?.close ?? null, latestVolume: last?.volume ?? null, avgDelivery: avg(dels), avgVolume: avg(vols), spikeCount };
}
function computeVolatility(series) {
  const rets = [];
  for (let i = series.close.length - 1; i > 0 && rets.length < 20; i--) { const a = series.close[i], b = series.close[i - 1]; if (a != null && b != null && b !== 0) rets.push((a - b) / b); }
  const m = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const sd = rets.length < 2 ? 0 : Math.sqrt(rets.reduce((s, x) => s + (x - m) ** 2, 0) / (rets.length - 1));
  const swingPct = sd * 100, swing = pctRange(swingPct, 1.0, 4.0);
  const vols = series.volume, ratios = [];
  for (let i = vols.length - 1; i >= 0 && ratios.length < 20; i--) { const v = vols[i]; if (v == null) continue; const prev = []; for (let j = i - 1; j >= 0 && prev.length < 20; j--) if (vols[j] != null) prev.push(vols[j]); if (prev.length < 5) continue; const a = prev.reduce((x, y) => x + y, 0) / prev.length; if (a > 0) ratios.push(Math.min(v / a, 5)); }
  const busy = ratios.filter((r) => r >= 1).sort((a, b) => b - a).slice(0, 8);
  const agitationX = busy.length ? busy.reduce((a, b) => a + b, 0) / busy.length : 1;
  const agitation = pctRange(agitationX, 1.2, 3.0);
  const delRecent = []; for (let i = series.deliveryPct.length - 1; i >= 0 && delRecent.length < 10; i--) if (series.deliveryPct[i] != null) delRecent.push(series.deliveryPct[i]);
  const deliveryPct = delRecent.length ? delRecent.reduce((a, b) => a + b, 0) / delRecent.length : 50;
  const weak = 100 - pctRange(deliveryPct, 30, 72);
  const score = Math.round((swing + agitation + weak) / 3);
  const band = score < 30 ? 'Calm' : score < 50 ? 'Steady' : score < 70 ? 'Jumpy' : 'Nervous';
  const BAND_COLOR = { Calm: '#00973D', Steady: '#00A65B', Jumpy: '#EFAE0E', Nervous: '#D91701' };
  const jumpy = swing >= 55, churny = weak >= 55 || agitation >= 60, held = weak < 40;
  let read;
  if (jumpy && held) read = `Jumpy (±${swingPct.toFixed(1)}%/day), but people keep the shares — a healthy kind of busy.`;
  else if (jumpy && churny) read = `Nervous — big swings with lots of day-trading and little kept (${Math.round(deliveryPct)}% delivery).`;
  else if (!jumpy && !churny) read = `Calm — small, steady moves, and people keep most of what they trade.`;
  else if (churny) read = `A bit restless — not much is kept, so more day-trading than holding.`;
  else read = `Moderate — some movement, but nothing alarming.`;
  return {
    score, band, color: BAND_COLOR[band], read,
    ingredients: [
      { label: 'Price swing', value: Math.round(swing), detail: `±${(Math.round(swingPct * 10) / 10).toFixed(1)}% on a typical day` },
      { label: 'Volume buzz', value: Math.round(agitation), detail: `busy days ran ${(Math.round(agitationX * 10) / 10).toFixed(1)}× normal` },
      { label: 'Day-trading', value: Math.round(weak), detail: `${Math.round(deliveryPct)}% delivery (kept, not flipped)` },
    ],
  };
}
function vixInfo(close) {
  const latest = [...close].reverse().find((v) => v != null) ?? null, v = latest ?? 0;
  const band = v < 13 ? 'Low' : v < 18 ? 'Normal' : v < 25 ? 'Elevated' : 'High';
  const color = v < 13 ? '#00973D' : v < 18 ? '#00A65B' : v < 25 ? '#EFAE0E' : '#D91701';
  return { latest: latest != null ? Math.round(latest * 10) / 10 : null, band, color };
}

/* --------------------------------------------------------------- charts ---- */
// Volume bars + delivery % line, dual axis, gold spike dots. ~6 months.
function comboChart(points, color) {
  const W = 940, H = 300, padL = 54, padR = 52, padT = 16, padB = 34;
  const iw = W - padL - padR, ih = H - padT - padB;
  const vols = points.map((p) => p.volume).filter((v) => v != null);
  const volTop = Math.max(1, ...vols) * 1.08;
  const n = points.length, bw = iw / n;
  const x = (i) => padL + i * bw;
  const yVol = (v) => padT + ih - (v / volTop) * ih;
  const yDel = (d) => padT + ih - (d / 100) * ih;
  let bars = '';
  points.forEach((p, i) => {
    if (p.volume == null) return;
    const spike = p.spikeRatio != null && p.spikeRatio >= 2;
    const h = ih - (yVol(p.volume) - padT);
    bars += `<rect x="${(x(i) + bw * 0.12).toFixed(1)}" y="${yVol(p.volume).toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="0.8" fill="${spike ? UI.gold : withAlpha(color, 0.5)}"/>`;
  });
  // delivery line (skip null gaps)
  let dPath = '', started = false, dots = '';
  points.forEach((p, i) => {
    if (p.deliveryPct == null) { started = false; return; }
    const px = x(i) + bw / 2, py = yDel(p.deliveryPct);
    dPath += `${started ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`;
    started = true;
    if (p.spikeRatio != null && p.spikeRatio >= 2) dots += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3" fill="${UI.gold}" stroke="#fff" stroke-width="1"/>`;
  });
  // gridlines + axes
  let grid = '', yl = '', yr = '';
  for (let k = 0; k <= 2; k++) {
    const gy = padT + (ih * k) / 2;
    grid += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="#000" stroke-opacity="0.06"/>`;
    yl += `<text x="${padL - 7}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="ax">${compactShares(volTop * (1 - k / 2)).replace(' ', '')}</text>`;
    yr += `<text x="${W - padR + 7}" y="${(gy + 3.5).toFixed(1)}" text-anchor="start" class="ax">${Math.round(100 * (1 - k / 2))}%</text>`;
  }
  // x month labels
  let xl = '', lastM = '';
  points.forEach((p, i) => { const mk = p.date.slice(0, 7); if (mk !== lastM) { lastM = mk; xl += `<text x="${(x(i) + bw / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" class="ax">${monthAxis(p.date)}</text>`; } });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet" font-family="Rubik,system-ui,sans-serif">
    ${grid}${bars}<path d="${dPath}" fill="none" stroke="${shade(color, -0.28)}" stroke-width="2.4" stroke-linejoin="round"/>${dots}${yl}${yr}${xl}
  </svg>`;
}
// Price line (area) with coloured event markers. ~12 months.
function priceEventChart(series, markers, color) {
  const W = 940, H = 250, padL = 50, padR = 14, padT = 26, padB = 26;
  const iw = W - padL - padR, ih = H - padT - padB;
  const n = series.dates.length, start = Math.max(0, n - 252);
  const dates = series.dates.slice(start), closes = series.close.slice(start);
  const pts = dates.map((d, i) => ({ d, c: closes[i] })).filter((p) => p.c != null);
  const cs = pts.map((p) => p.c), lo = Math.min(...cs), hi = Math.max(...cs), span = hi - lo || 1;
  const idx = (d) => dates.indexOf(d);
  const x = (i) => padL + (i / Math.max(1, dates.length - 1)) * iw;
  const y = (c) => padT + ih - ((c - lo) / span) * ih;
  let path = '', area = '', started = false;
  pts.forEach((p) => { const px = x(idx(p.d)), py = y(p.c); path += `${started ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`; area += `${started ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`; started = true; });
  const firstX = x(idx(pts[0].d)), lastX = x(idx(pts[pts.length - 1].d));
  area = `M${firstX.toFixed(1)},${(padT + ih).toFixed(1)} ` + area.replace(/^M/, 'L') + ` L${lastX.toFixed(1)},${(padT + ih).toFixed(1)} Z`;
  let grid = '', yl = '';
  for (let k = 0; k <= 2; k++) { const gy = padT + (ih * k) / 2, val = hi - (span * k) / 2; grid += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="#000" stroke-opacity="0.06"/>`; yl += `<text x="${padL - 7}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="ax">${priceInr(val)}</text>`; }
  let xl = '', lastM = ''; dates.forEach((d, i) => { const mk = d.slice(0, 7); if (mk !== lastM) { lastM = mk; xl += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${monthAxis(d)}</text>`; } });
  let mk = '';
  markers.forEach((mm) => {
    let i = idx(mm.date); if (i < 0) { // nearest trading day on/after
      i = dates.findIndex((d) => d >= mm.date); if (i < 0) return; }
    const px = x(i), c = closes[i] ?? (pts.find((p) => p.d >= mm.date) || {}).c; if (c == null) return; const py = y(c);
    mk += `<line x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${(padT + ih).toFixed(1)}" stroke="${mm.color}" stroke-opacity="0.28" stroke-dasharray="2 2"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="${mm.color}" stroke="#fff" stroke-width="1.4"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet" font-family="Rubik,system-ui,sans-serif">
    ${grid}<path d="${area}" fill="${withAlpha(color, 0.10)}"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.2"/>${mk}${yl}${xl}
  </svg>`;
}
// Mini sparkline for a value series.
function spark(values, color, { W = 260, H = 46 } = {}) {
  const vs = values.filter((v) => v != null); if (vs.length < 2) return '';
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const x = (i) => (i / (values.length - 1)) * (W - 4) + 2;
  const y = (v) => H - 4 - ((v - lo) / span) * (H - 8);
  let path = '', started = false;
  values.forEach((v, i) => { if (v == null) return; path += `${started ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; started = true; });
  const last = values[values.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="none" font-family="Rubik,system-ui,sans-serif"><path d="${path}" fill="none" stroke="${color}" stroke-width="2"/><circle cx="${x(values.length - 1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="2.6" fill="${color}"/></svg>`;
}
// Semicircle gauge 0..100 — top half-circle swept 180°→360° (so it arcs ABOVE
// the pivot in SVG's y-down space), tri-colour track with a needle.
function gauge(score, color) {
  const W = 200, H = 118, cx = W / 2, cy = 100, r = 80;
  const s = Math.max(0, Math.min(100, score));
  const A0 = Math.PI, A1 = 2 * Math.PI;
  const ang = A0 + (A1 - A0) * (s / 100);
  const pol = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const seg = (from, to, col, w) => {
    const [x1, y1] = pol(from), [x2, y2] = pol(to);
    const large = to - from > Math.PI ? 1 : 0;
    return `<path d="M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${large} 1 ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  };
  const t1 = A0 + (A1 - A0) * 0.33, t2 = A0 + (A1 - A0) * 0.66;
  const [nx, ny] = pol(ang);
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" font-family="Rubik,system-ui,sans-serif">
    ${seg(A0, t1, withAlpha('#00973D', 0.9), 13)}${seg(t1, t2, withAlpha('#EFAE0E', 0.9), 13)}${seg(t2, A1, withAlpha('#D91701', 0.9), 13)}
    <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${UI.ink}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="5.5" fill="${UI.ink}"/>
    <text x="${cx}" y="${cy - 26}" text-anchor="middle" font-size="30" font-weight="800" fill="${color}">${s}</text>
    <text x="${cx}" y="${cy - 12}" text-anchor="middle" font-size="9" fill="${UI.grey}">out of 100</text>
  </svg>`;
}
// Horizontal bars (sorted by caller).
function hbars(rows, { labelW = 118, max = null, unit = '%' } = {}) {
  const mx = max ?? Math.max(0.1, ...rows.map((r) => r.value));
  return `<div style="display:flex;flex-direction:column;gap:7px">` + rows.map((r) => `
    <div style="display:flex;align-items:center;gap:8px">
      <div style="width:${labelW}px;flex:none;font-size:10.5px;line-height:1.1">
        <div style="font-weight:700;color:${UI.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.label)}</div>
        ${r.sub ? `<div style="color:${UI.grey};font-size:9px">${esc(r.sub)}</div>` : ''}
      </div>
      <div style="flex:1;background:#00000008;border-radius:5px;height:18px;position:relative;overflow:hidden">
        <div style="position:absolute;left:0;top:0;bottom:0;width:${Math.max(2, (r.value / mx) * 100).toFixed(1)}%;background:${r.color};border-radius:5px"></div>
      </div>
      <div style="width:50px;flex:none;text-align:right;font-weight:800;font-size:11px;color:${r.color}" class="tnum">${r.valueLabel ?? (unit === '%' ? `±${r.value.toFixed(1)}%` : r.value)}</div>
    </div>`).join('') + `</div>`;
}

/* --------------------------------------------------------- UI fragments ---- */
const chip = (text, color, soft = true) => `<span style="display:inline-block;padding:1.5px 7px;border-radius:999px;font-size:9.5px;font-weight:700;${soft ? `background:${withAlpha(color, 0.12)};color:${color}` : `background:${color};color:#fff`}">${esc(text)}</span>`;
const sectionTitle = (kicker, title, accent, sub) => `
  <div style="display:flex;align-items:baseline;gap:8px;margin:0 0 7px">
    <span style="width:4px;height:17px;border-radius:3px;background:${accent};display:inline-block;transform:translateY(3px)"></span>
    <div><div style="font-size:9px;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:${accent}">${esc(kicker)}</div>
    <div style="font-size:15px;font-weight:800;color:${UI.ink};line-height:1.15">${esc(title)}</div></div>
    ${sub ? `<div style="margin-left:auto;font-size:10px;color:${UI.grey};text-align:right;max-width:40%">${esc(sub)}</div>` : ''}
  </div>`;

/* --------------------------------------------------------- build one ------- */
function buildHtml(key) {
  const co = COMPANIES[key];
  const accent = co.color;
  const series = D.history.tickers[key];
  const meta = D.metadata;
  const asOf = series.dates[series.dates.length - 1];

  // windows
  const win6 = buildWindow(series, 126);
  const badge6 = deliveryBadge(win6.map((p) => p.deliveryPct), 'the last 6 months');
  const stats6 = windowStats(win6);
  const win2y = buildWindow(series, 504);
  const vol = computeVolatility(series);
  const vix = vixInfo(D.vix?.close ?? []);
  const fund = D.fundamentals?.tickers?.[key];

  // 2y delivery sparkline values (monthly-ish downsample for smoothness)
  const delSeries2y = win2y.map((p) => p.deliveryPct);

  /* ---- KPI tiles ---- */
  const firstClose6 = (win6.find((p) => p.close != null) || {}).close ?? null;
  const chg6 = firstClose6 != null && stats6.latestClose != null ? ((stats6.latestClose - firstClose6) / firstClose6) * 100 : null;
  const kpis = [
    { label: 'Last close', value: priceInr(stats6.latestClose), sub: dayMon(asOf), color: accent },
    { label: 'Price · 6M', value: signPct(chg6, 1), sub: '6-month change', color: chg6 == null ? UI.grey : chg6 >= 0 ? UI.green : UI.red },
    { label: 'Delivery · 6M', value: pct(badge6.recent, 0), sub: `vs ${pct(badge6.older, 0)} before`, color: badge6.color },
    { label: 'Volatility', value: String(vol.score), sub: vol.band, color: vol.color },
    { label: 'Spike days · 6M', value: String(stats6.spikeCount), sub: 'vol > 2× normal', color: UI.goldDark },
    { label: 'Market value', value: fund?.marketCap != null ? `₹${num(fund.marketCap)} Cr` : '—', sub: 'approx. size', color: UI.purple },
  ];
  const kpiHtml = kpis.map((k) => `
    <div style="flex:1;min-width:0;border:1px solid ${withAlpha(k.color, 0.22)};background:${withAlpha(k.color, 0.055)};border-radius:11px;padding:8px 10px">
      <div style="font-size:8.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:${UI.grey};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(k.label)}</div>
      <div class="tnum" style="font-size:18px;font-weight:800;color:${k.color};line-height:1.1;margin-top:2px">${k.value}</div>
      <div style="font-size:9px;color:${UI.grey};margin-top:1px">${esc(k.sub)}</div>
    </div>`).join('');

  /* ---- Business tiles ---- */
  const bt = [
    { label: 'Revenue growth', v: fund?.revenueGrowthPct, hint: 'sales, 3-yr' },
    { label: 'Profit growth', v: fund?.profitGrowthPct, hint: 'net profit, 3-yr' },
    { label: fund?.profitability?.label ?? 'Net margin', v: fund?.profitability?.value ?? fund?.netMarginPct, hint: (fund?.profitability?.label === 'Return on equity' ? "per ₹ owners' money" : 'per ₹ of sales') },
  ];
  const btHtml = bt.map((t) => { const up = t.v != null && t.v >= 0; const c = t.v == null ? UI.grey : up ? UI.green : UI.red; return `
    <div style="flex:1;border:1px solid ${withAlpha(c, 0.22)};background:${withAlpha(c, 0.06)};border-radius:10px;padding:7px 9px">
      <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:${UI.grey}">${esc(t.label)}</div>
      <div class="tnum" style="font-size:17px;font-weight:800;color:${c};line-height:1.1;margin-top:1px">${t.v == null ? '—' : `${up ? '' : ''}${pct(t.v, t.label.includes('margin') || t.label.includes('equity') ? 1 : 0)}`}</div>
      <div style="font-size:8.5px;color:${UI.grey}">${esc(t.hint)}</div>
    </div>`; }).join('');

  /* ---- Big moves ---- */
  const WHY = { reported: { label: 'Reported', color: UI.green }, possible: { label: 'Possible', color: UI.goldDark }, unknown: { label: 'No clear reason', color: UI.grey } };
  const moves = [...(D.bigMoves?.tickers?.[key] ?? [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  const movesShown = moves; // show every >5% day — the snapshot misses nothing
  const movesRows = movesShown.map((m) => {
    const up = m.direction === 'up', mc = up ? UI.green : UI.red; const w = WHY[m.why?.status ?? 'unknown'];
    const spike = m.volumeSpikeX != null && m.volumeSpikeX >= 2;
    const reason = m.why?.reason ? esc(m.why.reason) : `<span style="color:${UI.grey}">No filing, result or deal lined up with this day.</span>`;
    const src = m.why?.source?.url ? ` <a href="${esc(m.why.source.url)}" style="color:${mc};text-decoration:none;font-weight:600">· source↗</a>` : (m.why?.source?.label ? ` <span style="color:${UI.grey}">· ${esc(m.why.source.label).slice(0, 40)}</span>` : '');
    return `<tr>
      <td class="tnum" style="white-space:nowrap;font-weight:600">${dayMon(m.date)} '${m.date.slice(2, 4)}</td>
      <td class="tnum" style="text-align:right;font-weight:800;color:${mc}">${signPct(m.movePct, 1)}</td>
      <td class="tnum" style="text-align:center;color:${spike ? UI.goldDark : UI.slate};font-weight:${spike ? 700 : 400}">${m.volumeSpikeX == null ? '—' : m.volumeSpikeX + '×'}</td>
      <td class="tnum" style="text-align:center;color:${UI.slate}">${pct(m.deliveryPct, 0)}</td>
      <td style="text-align:center">${chip(w.label, w.color)}</td>
      <td style="color:${UI.slate};line-height:1.25">${reason}${src}</td>
    </tr>`;
  }).join('');
  const statusCount = moves.reduce((a, m) => { const s = m.why?.status ?? 'unknown'; a[s] = (a[s] || 0) + 1; return a; }, {});

  /* ---- price + events markers ---- */
  const resultRows = D.results?.tickers?.[key] ?? [];
  const firstDate = series.dates[Math.max(0, series.dates.length - 252)];
  const markers = [];
  resultRows.forEach((r) => { if (r.resultDate && r.resultDate >= firstDate) markers.push({ date: r.resultDate, color: accent }); });
  (D.events?.events ?? []).forEach((e) => { if (e.date >= firstDate && (e.kind === 'RBI' || e.kind === 'FED')) markers.push({ date: e.date, color: e.kind === 'RBI' ? UI.blue : UI.purple }); });

  /* ---- results table ---- */
  const TAG = { Strong: UI.green, Solid: UI.greenLighter, Mixed: UI.goldDark, Weak: UI.red };
  const resRows = resultRows.slice(0, 8).map((r) => {
    const mv = r.reaction.priceMovePct; const mc = mv == null ? UI.grey : mv >= 0 ? UI.green : UI.red;
    const loss = r.netProfit != null && r.netProfit < 0;
    return `<tr>
      <td style="font-weight:700;white-space:nowrap">${esc(r.quarter)} ${chip(r.tag, TAG[r.tag] ?? UI.grey)}</td>
      <td class="tnum" style="text-align:right">${r.revenueYoYPct == null ? '—' : `<b style="color:${r.revenueYoYPct >= 0 ? UI.green : UI.red}">${signPct(r.revenueYoYPct, 1)}</b>`} <span style="color:${UI.grey};font-size:9px">₹${num(r.revenue)}cr</span></td>
      <td class="tnum" style="text-align:right">${loss ? `<b style="color:${UI.red}">loss</b>` : r.profitYoYPct == null ? '—' : `<b style="color:${r.profitYoYPct >= 0 ? UI.green : UI.red}">${signPct(r.profitYoYPct, 1)}</b>`} <span style="color:${UI.grey};font-size:9px">₹${num(r.netProfit)}cr</span></td>
      <td class="tnum" style="text-align:right;font-weight:800;color:${mc}">${mv == null ? '—' : signPct(mv, 1)}</td>
      <td class="tnum" style="text-align:center;color:${UI.slate}">${r.reaction.volumeSpikeX == null ? '—' : r.reaction.volumeSpikeX + '×'}</td>
      <td class="tnum" style="text-align:center;color:${UI.slate}">${pct(r.reaction.deliveryPct, 0)}</td>
    </tr>`;
  }).join('');

  /* ---- reactivity ranking (all 5) ---- */
  const rankRows = ORDER.map((k) => {
    const rs = D.results?.tickers?.[k] ?? []; const mvs = rs.map((r) => r.reaction.priceMovePct).filter((v) => v != null).map(Math.abs);
    if (!mvs.length) return null; const a = mvs.reduce((x, y) => x + y, 0) / mvs.length;
    return { label: COMPANIES[k].short, sub: COMPANIES[k].sector, value: Math.round(a * 10) / 10, color: COMPANIES[k].color };
  }).filter(Boolean).sort((a, b) => b.value - a.value);

  /* ---- deals (dedupe the same trade reported in both bulk & block feeds) ---- */
  const shortName = (nm) => !nm ? 'Unknown' : nm.replace(/\b(LLP|LIMITED|LTD|PVT|PRIVATE|INDIA|FUND|AIF|THE)\b\.?/gi, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const dealMap = new Map();
  for (const d of D.deals?.tickers?.[key] ?? []) {
    const nm = shortName(d.clientName);
    const kk = `${d.date}|${nm}|${d.side}|${d.quantity}|${d.price}`;
    if (!dealMap.has(kk)) dealMap.set(kk, { ...d, nm, types: new Set([d.dealType]) });
    else dealMap.get(kk).types.add(d.dealType);
  }
  const deals = [...dealMap.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  const dealRows = deals.length ? deals.map((d) => `<tr>
      <td class="tnum" style="white-space:nowrap">${dayMon(d.date)} '${d.date.slice(2, 4)}</td>
      <td style="font-weight:600;white-space:nowrap">${esc(trunc(d.nm, 14))}</td>
      <td style="text-align:center">${d.side ? chip(d.side, d.side === 'BUY' ? UI.green : UI.red) : '—'}</td>
      <td style="text-align:center;color:${UI.grey};font-size:9px;text-transform:capitalize">${d.types.size > 1 ? 'Both' : [...d.types][0]}</td>
      <td class="tnum" style="text-align:right;white-space:nowrap">${compactShares(d.quantity)}</td>
      <td class="tnum" style="text-align:right;white-space:nowrap">${priceInr(d.price)}</td>
      <td class="tnum" style="text-align:right;font-weight:700;color:${d.after5dPct == null ? UI.grey : d.after5dPct >= 0 ? UI.green : UI.red}">${d.after5dPct == null ? '—' : signPct(d.after5dPct, 1)}</td>
    </tr>`).join('') : '';

  /* ---- brokers ---- */
  const STANCE = { bullish: UI.green, neutral: UI.goldDark, bearish: UI.red };
  const RV = { beat: ['Beat', UI.green], inline: ['In line', UI.goldDark], miss: ['Missed', UI.red] };
  const calls = D.brokers?.tickers?.[key] ?? [];
  const brokerRows = calls.length ? calls.map((c) => {
    const thesis = c.oneLineThesis || c.headline || '';
    return `<tr>
      <td class="tnum" style="white-space:nowrap;vertical-align:top">${c.date ? `${dayMon(c.date)} '${c.date.slice(2, 4)}` : '—'}</td>
      <td style="vertical-align:top">
        <div style="font-weight:700">${esc(c.broker)}${c.kind === 'initiation' ? ` ${chip('initiation', UI.blue)}` : ''}</div>
        ${thesis ? `<div style="font-size:9px;color:${UI.grey};line-height:1.25;margin-top:1px">“${esc(trunc(thesis, 150))}”</div>` : ''}
      </td>
      <td style="text-align:center;vertical-align:top">${c.rating ? chip(c.rating, STANCE[c.stance] ?? UI.grey, false) : '—'}</td>
      <td class="tnum" style="text-align:right;white-space:nowrap;vertical-align:top">${c.targetPrice != null ? priceInr(c.targetPrice) : '—'}${c.upsidePct != null ? ` <span style="color:${c.upsidePct >= 0 ? UI.green : UI.red};font-weight:700">${signPct(c.upsidePct, 0)}</span>` : ''}</td>
      <td style="text-align:center;vertical-align:top">${c.resultView && RV[c.resultView] ? chip(RV[c.resultView][0], RV[c.resultView][1]) : '—'}</td>
    </tr>`;
  }).join('') : '';

  /* ---- sector reactivity (all sectors, earnings) ---- */
  const secEntries = D.sectors?.sectors ? Object.entries(D.sectors.sectors) : [];
  const shortSector = (s) => s.replace(' / Cloud', '').replace(' / Finance', '').replace(' Distribution', '');
  const secBars = secEntries.map(([nm, s]) => ({ label: shortSector(nm), sub: `${s.earnings.quarters} results`, value: s.earnings.avgAbsMovePct ?? 0, color: s.color })).sort((a, b) => b.value - a.value);
  const mySector = secEntries.find(([, s]) => s.members.some((m) => COMPANIES[key] && m.name === co.name)) || secEntries.find(([nm]) => nm.startsWith(co.sector.split(' ')[0]));

  /* ---- "what to track next" ---- */
  const next = [];
  const latestRes = resultRows[0];
  if (latestRes) next.push(`<b>Next print:</b> last quarter (${esc(latestRes.quarter)}) was <b style="color:${TAG[latestRes.tag]}">${esc(latestRes.tag)}</b> — revenue ${signPct(latestRes.revenueYoYPct, 0)}, profit ${signPct(latestRes.profitYoYPct, 0)} YoY. Watch whether the next result sustains the trend and how delivery behaves on the reaction day (it was ${pct(latestRes.reaction.deliveryPct, 0)} last time).`);
  if (badge6.diff != null) next.push(`<b>Accumulation:</b> 6-month delivery ${badge6.diff >= 0 ? 'rose' : 'eased'} from ${pct(badge6.older, 0)} → ${pct(badge6.recent, 0)} (<b style="color:${badge6.color}">${esc(badge6.label)}</b>). Track whether real buyers keep building or start flipping.`);
  const topMove = moves[0];
  if (topMove) next.push(`<b>Last big move:</b> ${dayMon(topMove.date)} ${signPct(topMove.movePct, 1)} — ${esc((topMove.why?.reason || 'no clear driver found').slice(0, 130))}. Track follow-through + any broker estimate revisions.`);
  const upcoming = (D.events?.events ?? []).filter((e) => e.date > asOf && (e.kind === 'RBI' || e.kind === 'FED')).slice(0, 2);
  if (upcoming.length) next.push(`<b>On the calendar:</b> ${upcoming.map((e) => `${esc(e.label)} (${dayMon(e.date)})`).join(' · ')} — ${co.short} typically swings ${mySector ? `±${(mySector[1].events.RBI.avgAbsMovePct ?? 1).toFixed(1)}% on RBI / ±${(mySector[1].events.FED.avgAbsMovePct ?? 1).toFixed(1)}% on Fed` : 'modestly'} days (sector avg).`);
  next.push(`<b>Volatility:</b> ${co.short} reads <b style="color:${vol.color}">${vol.band} (${vol.score}/100)</b> — ${esc(vol.read)} Size positions around result dates accordingly.`);

  /* ---- staleness note ---- */
  const stale = sinceLabel(meta?.generatedAt);
  const staleStale = /day|w |mo/.test(stale);

  const css = `
    @page { size: A4; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html,body { margin:0; padding:0; font-family:'Rubik',system-ui,sans-serif; color:${UI.slate}; background:#fff; }
    .tnum { font-variant-numeric: tabular-nums; }
    .card { border:1px solid rgba(0,0,0,.08); border-radius:12px; padding:10px 12px; background:#fff; box-shadow:0 1px 2px rgba(22,22,22,.03),0 3px 10px rgba(22,22,22,.045); }
    .avoid { break-inside:avoid; }
    .mb { margin-bottom:10px; }
    .row { display:flex; gap:10px; align-items:stretch; }
    .row > * { min-width:0; }
    .stack { display:flex; flex-direction:column; gap:10px; }
    table { width:100%; border-collapse:collapse; font-size:10px; }
    thead { display:table-header-group; }
    th { font-size:8px; font-weight:800; text-transform:uppercase; letter-spacing:.05em; color:${UI.grey}; text-align:left; padding:3px 6px; border-bottom:1.5px solid rgba(0,0,0,.08); background:#fff; }
    td { padding:4px 6px; border-bottom:1px solid rgba(0,0,0,.045); vertical-align:top; }
    tr { break-inside:avoid; }
    tbody tr:nth-child(odd) { background:${withAlpha(co.color, 0.035)}; }
    .ax { font-size:9px; fill:${UI.grey}; }
    a { color:inherit; }
    .legend { display:flex; gap:10px; font-size:9px; color:${UI.grey}; align-items:center; flex-wrap:wrap; }
    .ld { width:8px;height:8px;border-radius:2px;display:inline-block;margin-right:3px;vertical-align:middle; }
  `;

  const legend = (items) => `<div class="legend">${items.map((i) => `<span><span class="ld" style="background:${i.c};${i.line ? 'height:3px;border-radius:2px;width:12px' : ''}${i.dot ? 'border-radius:50%' : ''}"></span>${esc(i.t)}</span>`).join('')}</div>`;

  /* ------------------------------ content blocks (flowing) ------------------- */
  const headerBlock = `
    <div class="avoid mb" style="display:flex;align-items:center;gap:11px;border-bottom:2px solid ${accent};padding-bottom:9px">
      <div style="width:44px;height:44px;border-radius:12px;background:${accent};color:#fff;display:grid;place-items:center;font-weight:800;font-size:17px;flex:none">${esc(co.short.slice(0, 2).toUpperCase())}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:21px;font-weight:800;color:${UI.ink};line-height:1.05">${esc(co.name)} ${chip(co.sector, accent)}</div>
        <div style="font-size:10.5px;color:${UI.grey};margin-top:2px">Volume &amp; Delivery snapshot — what people trade vs what they keep, what moved the stock, and what to watch next</div>
      </div>
      <div style="text-align:right;flex:none">
        <div style="font-size:10px;font-weight:700;color:${UI.slate}"><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${staleStale ? UI.goldDark : UI.green};margin-right:4px"></span>Data ${esc(stale)}</div>
        <div class="tnum" style="font-size:9.5px;color:${UI.grey};margin-top:2px">${dateLabel(meta?.dateRange?.from)} – ${dateLabel(asOf)}</div>
        <div class="tnum" style="font-size:9.5px;color:${UI.grey}">${num(meta?.tradingDays)} trading sessions</div>
      </div>
    </div>`;

  const kpiRow = `<div class="avoid mb" style="display:flex;gap:7px">${kpiHtml}</div>`;

  const overviewRow = `
    <div class="avoid mb row">
      <div class="card" style="flex:1.55">
        ${sectionTitle('Volume & Delivery', 'Daily trading vs the share people kept', accent, 'Last 6 months')}
        ${comboChart(win6, accent)}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:8px">
          ${legend([{ t: 'Volume', c: withAlpha(accent, 0.5) }, { t: 'Delivery %', c: shade(accent, -0.28), line: true }, { t: 'Busy day', c: UI.gold, dot: true }])}
          <span style="font-size:9px;color:${UI.grey};text-align:right">Bars = one day's trading (left). Line = share kept (right).</span>
        </div>
      </div>
      <div class="stack" style="flex:1">
        <div class="card" style="border-left:3px solid ${badge6.color};flex:1">
          <div style="font-size:8.5px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:${UI.grey}">Holders vs traders</div>
          <div style="font-size:17px;font-weight:800;color:${badge6.color};line-height:1.1;margin:3px 0">${esc(badge6.label)}</div>
          <div style="font-size:10px;color:${UI.slate};line-height:1.3">${esc(badge6.detail)}</div>
          <div style="margin-top:6px">${spark(delSeries2y, badge6.color, { W: 300, H: 38 })}</div>
          <div style="font-size:8.5px;color:${UI.grey};text-align:right">delivery %, last 2 years</div>
        </div>
        <div class="card">
          <div style="font-size:8.5px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:${UI.grey};margin-bottom:5px">Is the business any good?</div>
          <div style="display:flex;gap:6px">${btHtml}</div>
        </div>
      </div>
    </div>`;

  const timelineCard = `
    <div class="card avoid mb">
      ${sectionTitle('Timeline', 'Results & policy days on the price', accent, 'Last 12 months')}
      ${priceEventChart(series, markers, accent)}
      ${legend([{ t: 'Result day', c: accent, dot: true }, { t: 'RBI decision', c: UI.blue, dot: true }, { t: 'US Fed decision', c: UI.purple, dot: true }])}
    </div>`;

  const actionCard = `
    <div class="card avoid mb" style="background:${withAlpha(accent, 0.05)};border:1px solid ${withAlpha(accent, 0.22)}">
      ${sectionTitle('Action', 'What to track next', accent)}
      <ol style="margin:0;padding-left:16px;font-size:10px;line-height:1.4;color:${UI.slate}">
        ${next.map((n) => `<li style="margin-bottom:3px">${n}</li>`).join('')}
      </ol>
    </div>`;

  const bigMovesBlock = `
    <div class="avoid" style="margin-bottom:4px">
      ${sectionTitle('Big Moves', `What moved ${co.short} — every day it swung more than 5%`, accent, `${moves.length} days on record · ${statusCount.reported || 0} reported · ${statusCount.possible || 0} possible · ${statusCount.unknown || 0} unexplained`)}
    </div>
    <table class="mb">
      <thead><tr><th>Date</th><th style="text-align:right">Move</th><th style="text-align:center">Vol</th><th style="text-align:center">Deliv</th><th style="text-align:center">Why</th><th>AI explanation — evidence only, with source</th></tr></thead>
      <tbody>${movesRows}</tbody>
    </table>
    ${moves.length > movesShown.length ? `<div class="mb" style="font-size:9px;color:${UI.grey};text-align:center">Showing the ${movesShown.length} most recent of ${moves.length}. Older moves continue in the live dashboard.</div>` : ''}`;

  const earningsRow = `
    <div class="row mb">
      <div class="card avoid" style="flex:1.35">
        ${sectionTitle('Earnings', 'Results & how the stock reacted', accent, 'Next trading day')}
        <table>
          <thead><tr><th>Quarter</th><th style="text-align:right">Revenue YoY</th><th style="text-align:right">Profit YoY</th><th style="text-align:right">Next day</th><th style="text-align:center">Vol</th><th style="text-align:center">Kept</th></tr></thead>
          <tbody>${resRows || `<tr><td colspan="6" style="text-align:center;color:${UI.grey};padding:14px">No quarterly results on record.</td></tr>`}</tbody>
        </table>
      </div>
      <div class="card avoid" style="flex:1">
        ${sectionTitle('Sensitivity', 'Who reacts most to results?', UI.goldDark, 'All 5 · avg move')}
        ${hbars(rankRows, { labelW: 92 })}
        <div style="font-size:8.5px;color:${UI.grey};margin-top:6px">Bigger bar = the stock tends to swing more on the day it reports.</div>
      </div>
    </div>`;

  const dealsVolRow = `
    <div class="row mb">
      <div class="card avoid" style="flex:1.35">
        ${sectionTitle('Big Deals', 'Who bought & sold big blocks', accent, 'Bulk & block · 5-day after-move')}
        <table>
          <thead><tr><th>Date</th><th>Who</th><th style="text-align:center">Side</th><th style="text-align:center">Type</th><th style="text-align:right">Qty</th><th style="text-align:right">Price</th><th style="text-align:right">+5d</th></tr></thead>
          <tbody>${dealRows || `<tr><td colspan="7" style="text-align:center;color:${UI.grey};padding:14px">No bulk/block deals on record — rarer in steady, widely-held names.</td></tr>`}</tbody>
        </table>
      </div>
      <div class="card avoid" style="flex:1">
        ${sectionTitle('Volatility', 'Calm or nervous?', vol.color, `India VIX ${vix.latest ?? '—'} · ${vix.band}`)}
        <div style="display:flex;align-items:center;gap:8px">
          <div style="flex:none">${gauge(vol.score, vol.color)}</div>
          <div style="flex:1;min-width:0">
            <div style="font-size:10px;font-weight:700;color:${vol.color};line-height:1.25;margin-bottom:5px">${esc(vol.read)}</div>
            ${vol.ingredients.map((ing) => `
              <div style="margin-bottom:4px">
                <div style="display:flex;justify-content:space-between;font-size:9px"><span style="font-weight:700;color:${UI.slate}">${esc(ing.label)}</span><span class="tnum" style="font-weight:800;color:${UI.ink}">${ing.value}</span></div>
                <div style="height:5px;background:#0000000f;border-radius:3px;overflow:hidden;margin-top:1px"><div style="height:100%;width:${ing.value}%;background:${ing.value < 40 ? UI.green : ing.value < 65 ? UI.goldDark : UI.red};border-radius:3px"></div></div>
                <div style="font-size:8px;color:${UI.grey}">${esc(ing.detail)}</div>
              </div>`).join('')}
          </div>
        </div>
      </div>
    </div>`;

  const brokersRow = `
    <div class="row mb">
      <div class="card avoid" style="flex:1.6">
        ${sectionTitle('Brokers', 'What research desks are saying', accent, `${calls.length} recent call${calls.length === 1 ? '' : 's'} · from Telegram broker feeds`)}
        <table>
          <thead><tr><th>Date</th><th>Broker &amp; thesis</th><th style="text-align:center">Rating</th><th style="text-align:right">Target</th><th style="text-align:center">Quarter</th></tr></thead>
          <tbody>${brokerRows || `<tr><td colspan="5" style="text-align:center;color:${UI.grey};padding:14px">No live broker calls captured yet for ${esc(co.short)}.</td></tr>`}</tbody>
        </table>
      </div>
      <div class="card avoid" style="flex:1">
        ${sectionTitle('Sectors', 'Which sector reacts most to earnings?', UI.green, 'Peers, server-side')}
        ${hbars(secBars, { labelW: 80 })}
        ${mySector ? `<div style="font-size:8.5px;color:${UI.grey};margin-top:6px">${esc(shortSector(mySector[0]))} moves ±${(mySector[1].earnings.avgAbsMovePct ?? 0).toFixed(1)}% on earnings, ±${(mySector[1].events.RBI.avgAbsMovePct ?? 0).toFixed(1)}% on RBI, ±${(mySector[1].events.FED.avgAbsMovePct ?? 0).toFixed(1)}% on Fed days.</div>` : ''}
      </div>
    </div>`;

  // Repeating header (thin brand rule) + footer (disclaimer + page numbers).
  const header = `<div style="width:100%;padding:0 11mm;margin:0;-webkit-print-color-adjust:exact"><div style="height:3px;border-radius:2px;background:linear-gradient(90deg,#F36D06 0%,#00A65B 27%,#2E7CE4 52%,#8E44AD 76%,#D91701 100%)"></div></div>`;
  const footer = `<div style="width:100%;font-size:7px;color:#9a9a9a;font-family:'Rubik',Arial,sans-serif;padding:0 11mm;display:flex;justify-content:space-between;align-items:center;-webkit-print-color-adjust:exact"><span>${esc(co.name)} · Volume &amp; Delivery snapshot · data as of ${dateLabel(asOf)}</span><span>End-of-day figures. For information only — not investment advice.</span><span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(co.name)} — Volume & Delivery snapshot</title>
    <link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>${css}</style></head><body>${headerBlock}${kpiRow}${overviewRow}${timelineCard}${actionCard}${bigMovesBlock}${earningsRow}${dealsVolRow}${brokersRow}</body></html>`;

  return { html, header, footer };
}

/* ------------------------------------------------------------ render ------- */
async function render(keys) {
  mkdirSync(OUT, { recursive: true });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    for (const key of keys) {
      const { html, header, footer } = buildHtml(key);
      const htmlPath = join(OUT, `${key}.html`);
      const pdfPath = join(OUT, `${key}.pdf`);
      writeFileSync(htmlPath, html);
      const page = await browser.newPage();
      await page.goto('file://' + htmlPath, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
      try { await page.evaluate(() => document.fonts.ready); } catch {}
      await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: header,
        footerTemplate: footer,
        margin: { top: '13mm', bottom: '12mm', left: '11mm', right: '11mm' },
      });
      await page.close();
      console.log(`snapshot: ${key} -> public/snapshots/${key}.pdf  (+ .html)`);
    }
  } finally { await browser.close(); }
}

/* -------------------------------------------------------------- main ------- */
let args = process.argv.slice(2).map((s) => s.toUpperCase());
if (args.includes('ALL')) args = [...ORDER];
if (!args.length) args = ['ENTERO'];
const keys = args.filter((k) => COMPANIES[k] && D.history?.tickers?.[k]);
if (!keys.length) { console.error('No valid tickers. Known:', ORDER.join(', ')); process.exit(1); }
await render(keys);
