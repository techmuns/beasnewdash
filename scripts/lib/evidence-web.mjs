// Live web/news evidence for the Big Moves explainer. For one move (company + day)
// it searches the WHOLE web (pluggable provider) AND free Google News RSS with a
// broad query, an event-oriented query, and the bare name — "with and without
// keywords" — date-biased to [date-4, date+2]. Results are merged, deduped, de-
// noised against name collisions, and the ~10 closest to the move date are kept.
// Nothing is hardcoded; every query is built live from the company + date.

import { webSearch, webSearchProvider } from './websearch.mjs';
import { googleNews } from './news.mjs';

const DAYS_BACK = 4;
const DAYS_FWD = 2;
const KEEP = 10;
const SNIPPET_TOP = 3; // include the longer snippet only for the closest few

const shift = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const dayGap = (a, b) => (a && b ? Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000 : 999);
const canonicalUrl = (u) => {
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, '')}${x.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }
};
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @returns {Promise<{items:Array, provider:string, queries:number}>}
 *   items: [{ id, kind:'news'|'web', title, url, snippet, publisher, date }]
 */
export async function gatherWebEvidence({ searchName, date }) {
  const start = shift(date, -DAYS_BACK);
  const end = shift(date, DAYS_FWD);
  const queries = [
    `"${searchName}" share price`, // A — broad, no event keyword
    `"${searchName}" (results OR order OR deal OR CEO OR resignation OR management OR fraud OR raid OR penalty OR upgrade OR downgrade OR fundraise OR acquisition OR "block deal" OR guidance)`, // B — event-oriented
    `${searchName}`, // C — the pure name
  ];

  const batches = await Promise.all(
    queries.flatMap((q) => [
      webSearch(q, { start, end, count: 10 }).then((r) => r.map((x) => ({ ...x, kind: 'web' }))),
      googleNews(q, { start, end, max: 10 }).then((r) => r.map((x) => ({ ...x, kind: 'news' }))),
    ])
  );
  const raw = batches.flat();

  // Name-collision filter: require the distinctive tokens of the company name to
  // appear in the title or snippet (e.g. "entero", "e2e") so we don't attribute a
  // same-named foreign company's news to our stock.
  const needles = norm(searchName).split(' ').filter((w) => w.length >= 3);
  const relevant = raw.filter((x) => {
    const hay = `${norm(x.title)} ${norm(x.snippet)}`;
    return needles.length === 0 || needles.every((w) => hay.includes(w)) || hay.includes(norm(searchName));
  });

  // Dedupe by normalised URL, else by normalised title.
  const seen = new Map();
  for (const x of relevant) {
    const key = canonicalUrl(x.url) || norm(x.title);
    if (!key) continue;
    const prev = seen.get(key);
    if (!prev) seen.set(key, x);
    else if ((x.snippet?.length || 0) > (prev.snippet?.length || 0)) seen.set(key, x);
  }

  // Keep the ones closest to the move date (undated items sort last).
  const ranked = [...seen.values()]
    .sort((a, b) => dayGap(a.date, date) - dayGap(b.date, date))
    .slice(0, KEEP);

  const items = ranked.map((x, i) => ({
    id: `w${i}`,
    kind: x.kind,
    title: x.title,
    url: x.url,
    // The longer snippet only for the closest few, to bound the AI prompt size.
    snippet: i < SNIPPET_TOP ? String(x.snippet || '').slice(0, 300) : String(x.snippet || '').slice(0, 120),
    publisher: x.publisher || null,
    date: x.date || null,
  }));

  return { items, provider: webSearchProvider(), queries: queries.length };
}
