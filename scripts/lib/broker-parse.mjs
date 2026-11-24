// Broker research posts -> one record per (broker, company). PURE text parsing,
// adapted from Glow-Central-Research public/js/data/broker-reports-shared.js.
// The post's own words are the data: a stance exists only where a rating word
// was printed, a target only where a target was printed. Nothing is inferred.

export const STANCE_OF = {
  'STRONG BUY': 'bullish', BUY: 'bullish', ADD: 'bullish', ACCUMULATE: 'bullish', OUTPERFORM: 'bullish', OVERWEIGHT: 'bullish',
  HOLD: 'neutral', NEUTRAL: 'neutral', 'EQUAL WEIGHT': 'neutral', 'MARKET PERFORM': 'neutral',
  REDUCE: 'bearish', SELL: 'bearish', UNDERPERFORM: 'bearish', UNDERWEIGHT: 'bearish',
  // Rating words some houses print in PDFs (e.g. Sharekhan's "Positive").
  POSITIVE: 'bullish', NEGATIVE: 'bearish',
};
const RATING_WORDS = 'STRONG BUY|BUY|ADD|ACCUMULATE|OUTPERFORM|OVERWEIGHT|HOLD|NEUTRAL|EQUAL[- ]WEIGHT|MARKET PERFORM|REDUCE|SELL|UNDERPERFORM|UNDERWEIGHT';
const RATING_CELL = new RegExp(`^(?:${RATING_WORDS})$`);
const RATING_IN_POINTS = new RegExp(`\\b(?:initiate|maintain|reiterate|retain|upgrade(?:d)? to|downgrade(?:d)? to)\\s+(?:with\\s+|a\\s+|an\\s+)?["'“]?(${RATING_WORDS})\\b`, 'i');
const UPSIDE = /(-?\d+(?:\.\d+)?)\s*%\s*(UPSIDE|DOWNSIDE)/i;

const clean = (v) => String(v || '').replace(/#\w+/g, '').replace(/\s+/g, ' ').trim();
const normRating = (v) => {
  const w = clean(v).toUpperCase().replace('EQUAL-WEIGHT', 'EQUAL WEIGHT');
  return STANCE_OF[w] ? w : null;
};
const number = (v) => {
  const n = Number(String(v || '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const signedUpside = (m) => (m ? Number(m[1]) * (/down/i.test(m[2]) ? -1 : 1) : null);

function brokerName(v) {
  const name = clean(v).replace(/\s+on\s+.*$/i, '').replace(/[’']s$/i, '').replace(/[:\-–|]+$/, '').trim();
  if (!name || name.length > 60 || /\d%|https?:/i.test(name) || /^(?:initiating|today|the|our)\b/i.test(name)) return null;
  return name;
}
function companyAndPoints(rest) {
  const text = clean(rest);
  const cut = text.search(/\s*(?:[-–]|:)\s+(?=\S)/);
  const company = (cut > 0 ? text.slice(0, cut) : text).replace(/[.,;:\s]+$/, '').replace(/,\s*with\s*$/i, '').trim();
  const points = cut > 0 ? text.slice(cut).replace(/^\s*(?:[-–]|:)\s+/, '').trim() : null;
  return { company: company || null, points: points || null };
}

function report(post, f) {
  const rating = f.rating ? normRating(f.rating) : null;
  const points = f.points ? clean(f.points) : null;
  const pointsRating = !rating && points ? normRating(points.match(RATING_IN_POINTS)?.[1]) : null;
  const finalRating = rating || pointsRating;
  return {
    broker: f.broker,
    named: clean(f.company),
    kind: f.initiation ? 'initiation' : 'view',
    upsidePct: f.upsidePct ?? null,
    rating: finalRating,
    stance: finalRating ? STANCE_OF[finalRating] : null,
    target: f.target ?? null,
    points,
    reportTitle: f.reportTitle ? clean(f.reportTitle) : null,
    postId: Number(post.id),
    url: post.url,
    publishedAt: post.publishedAt || null,
  };
}

function digestLine(line) {
  const text = clean(line);
  const initiation = /^initiating coverage on\s+/i.test(text);
  const body = text.replace(/^initiating coverage on\s+/i, '');
  const colon = body.match(new RegExp(`^([^:|]+?)\\s*:\\s*(${RATING_WORDS})\\s*\\|\\s*TP\\s*[:₹]?\\s*(?:Rs\\.?\\s*)?([\\d,]+(?:\\.\\d+)?)\\s*\\|?\\s*(.*)$`));
  if (colon) return { company: colon[1], rating: colon[2], target: number(colon[3]), points: colon[4] || null, initiation };
  const cells = body.split('|').map((c) => c.trim()).filter(Boolean);
  if (cells.length < 2 || cells.length > 4 || /[:]/.test(cells[0])) return null;
  const rating = cells.slice(1).find((c) => RATING_CELL.test(c.toUpperCase().replace('EQUAL-WEIGHT', 'EQUAL WEIGHT')));
  const tp = cells.slice(1).map((c) => c.match(/^TP\s*[:₹]?\s*(?:Rs\.?\s*)?([\d,]+(?:\.\d+)?)$/i)).find(Boolean);
  if (!rating && !tp) return null;
  return { company: cells[0], rating: rating || null, target: tp ? number(tp[1]) : null, points: null, initiation };
}

/** Every broker report a post carries (often zero). */
export function parseBrokerPost(post) {
  const text = String(post?.text || '');
  if (!text.trim() || !post?.url) return [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const header = clean(lines[0]);
  if (/\bIPO\s+No\w*\b/i.test(header)) return [];

  const sees = header.match(/^(.+?)\s+sees\s+(-?\d+(?:\.\d+)?)\s*%\s*(UPSIDE|DOWNSIDE)\s+in\s+(.+)$/i);
  if (sees) {
    const broker = brokerName(sees[1]);
    const { company, points } = companyAndPoints(sees[4]);
    return broker && company ? [report(post, { broker, company, points, upsidePct: signedUpside([null, sees[2], sees[3]]) })] : [];
  }
  const init = header.match(/^(.+?)\s+initiat(?:ing|es|ed)\s+coverage\s+on\s+(.+)$/i);
  if (init && !/^initiating\b/i.test(header)) {
    const broker = brokerName(init[1]);
    const upside = init[2].match(UPSIDE);
    const { company, points } = companyAndPoints(init[2].replace(/,?\s*with\s+-?\d+(?:\.\d+)?\s*%\s*(?:UPSIDE|DOWNSIDE)/i, ''));
    return broker && company ? [report(post, { broker, company, points, upsidePct: signedUpside(upside), initiation: true })] : [];
  }

  const morning = header.match(/^(.+?)[’']s\s+Morning India\b/i);
  const digest = header.match(/^(.+?)\s+on(?:\s*\([^)]*\))?\s*$/i) || header.match(/^(.+?)\s+(?:update|result preview|pick|picks|top picks)\b/i);
  const broker = brokerName((morning || digest)?.[1]);
  if (!broker) return [];
  const title = (header.match(/[-–]\s+(.+)$/) || [])[1] || null;
  const out = [];
  for (const line of lines.slice(1)) {
    const row = digestLine(line);
    if (row) {
      out.push(report(post, { broker, company: row.company, rating: row.rating, target: row.target, points: row.points, initiation: row.initiation, reportTitle: row.points ? null : title }));
      continue;
    }
    if (!morning) continue;
    const idea = clean(line).match(/^(initiating coverage on\s+)?([^,|:]+?),\s*with\s+(-?\d+(?:\.\d+)?)\s*%\s*(UPSIDE|DOWNSIDE)(?:\s*[-–]\s*(.*))?$/i);
    if (idea) { out.push(report(post, { broker, company: idea[2], upsidePct: signedUpside([null, idea[3], idea[4]]), points: idea[5] || null, initiation: !!idea[1] })); continue; }
    const p = companyAndPoints(line);
    if (p.company && p.points && p.company.split(' ').length <= 6) out.push(report(post, { broker, company: p.company, points: p.points }));
  }
  return out;
}

// Resolve a parsed company name to one of our 5 tickers. Precise, to avoid
// matching look-alikes (ICICI Bank ≠ ICICI Pru / Lombard / Securities; HDFC
// Life ≠ HDFC Bank / HDFC AMC).
const RESOLVERS = [
  ['ICICIBANK', /\bicici\s*bank\b|\bicicibank\b/i],
  ['ENTERO', /\bentero\b/i],
  ['SBFC', /\bsbfc\b/i],
  ['E2E', /\be2e\b/i],
  ['HDFCLIFE', /\bhdfc\s*life\b|\bhdfclife\b/i],
];
export function resolveTicker(name) {
  const s = String(name || '');
  for (const [tk, re] of RESOLVERS) if (re.test(s)) return tk;
  return null;
}

/** The broker's call in its own terms, for display. */
export function brokerCall(r) {
  const parts = [];
  if (r.rating) parts.push(r.rating);
  if (r.target != null) parts.push(`TP ₹${r.target.toLocaleString('en-IN')}`);
  if (r.upsidePct != null) parts.push(`${Math.abs(r.upsidePct)}% ${r.upsidePct < 0 ? 'downside' : 'upside'}`);
  return parts.join(' · ');
}
