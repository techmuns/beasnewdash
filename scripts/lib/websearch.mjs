// Pluggable WHOLE-WEB search for the Big Moves explainer. The provider is chosen
// by env so nothing is hardcoded to one vendor, and the whole module degrades to
// an empty result (never throws) when no key is set — the pipeline then relies on
// the free Google News RSS fallback (scripts/lib/news.mjs).
//
//   WEB_SEARCH_PROVIDER = "brave" | "tavily" | "serpapi" | "google-cse"  (default "brave")
//   WEB_SEARCH_API_KEY  = the provider key (a GitHub Actions secret)
//   WEB_SEARCH_CX       = Google Programmable Search engine id (google-cse only)
//
// Every provider is normalised to: [{ title, url, snippet, publisher, date }].

const PROVIDER = (process.env.WEB_SEARCH_PROVIDER || 'brave').trim().toLowerCase();
const KEY = (process.env.WEB_SEARCH_API_KEY || '').trim();
const UA = 'Mozilla/5.0 (compatible; MarketDashBot/1.0)';

export function webSearchConfigured() {
  return !!KEY;
}
export function webSearchProvider() {
  return KEY ? PROVIDER : 'none';
}

const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};
const clean = (s) =>
  String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Search the whole web. `start`/`end` are YYYY-MM-DD and bias results to the move
 * window. Returns [] on any error or when unconfigured.
 */
export async function webSearch(query, { start, end, count = 10 } = {}) {
  if (!KEY) return [];
  try {
    let items = [];
    if (PROVIDER === 'brave') items = await brave(query, { start, end, count });
    else if (PROVIDER === 'tavily') items = await tavily(query, { start, end, count });
    else if (PROVIDER === 'serpapi') items = await serpapi(query, { start, end, count });
    else if (PROVIDER === 'google-cse') items = await googleCse(query, { start, end, count });
    else return [];
    return (items || []).filter((x) => x && x.url && x.title);
  } catch {
    return []; // a search failure must never break the run
  }
}

// ---- Brave Search API ----
// GET /res/v1/web/search?q=&count=&freshness=YYYY-MM-DDtoYYYY-MM-DD  header X-Subscription-Token
async function brave(query, { start, end, count }) {
  const u = new URL('https://api.search.brave.com/res/v1/web/search');
  u.searchParams.set('q', query);
  u.searchParams.set('count', String(count));
  u.searchParams.set('country', 'in');
  u.searchParams.set('search_lang', 'en');
  if (start && end) u.searchParams.set('freshness', `${start}to${end}`);
  const r = await fetch(u, {
    headers: { 'X-Subscription-Token': KEY, Accept: 'application/json', 'User-Agent': UA },
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status !== 200) return [];
  const j = await r.json();
  return (j?.web?.results || []).map((x) => ({
    title: clean(x.title),
    url: x.url,
    snippet: clean(x.description),
    publisher: x.profile?.name || host(x.url),
    date: x.page_age || x.age || null,
  }));
}

// ---- Tavily ----
// POST /search {api_key, query, search_depth:"advanced", max_results, start_date, end_date, include_raw_content}
async function tavily(query, { start, end, count }) {
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      api_key: KEY,
      query,
      search_depth: 'advanced',
      max_results: count,
      include_raw_content: true,
      ...(start && end ? { start_date: start, end_date: end } : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (r.status !== 200) return [];
  const j = await r.json();
  return (j?.results || []).map((x) => ({
    title: clean(x.title),
    url: x.url,
    snippet: clean(x.content || x.raw_content).slice(0, 500),
    publisher: host(x.url),
    date: x.published_date || null,
  }));
}

// ---- SerpApi (Google engine) ----
async function serpapi(query, { start, end, count }) {
  const u = new URL('https://serpapi.com/search.json');
  u.searchParams.set('engine', 'google');
  u.searchParams.set('q', query);
  u.searchParams.set('num', String(count));
  u.searchParams.set('gl', 'in');
  u.searchParams.set('hl', 'en');
  u.searchParams.set('api_key', KEY);
  if (start && end) u.searchParams.set('tbs', `cdr:1,cd_min:${fmtUS(start)},cd_max:${fmtUS(end)}`);
  const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (r.status !== 200) return [];
  const j = await r.json();
  return (j?.organic_results || []).map((x) => ({
    title: clean(x.title),
    url: x.link,
    snippet: clean(x.snippet),
    publisher: x.source || host(x.link),
    date: x.date || null,
  }));
}

// ---- Google Programmable Search (CSE) ----
async function googleCse(query, { start, end, count }) {
  const cx = (process.env.WEB_SEARCH_CX || '').trim();
  if (!cx) return [];
  const u = new URL('https://www.googleapis.com/customsearch/v1');
  u.searchParams.set('key', KEY);
  u.searchParams.set('cx', cx);
  u.searchParams.set('q', query);
  u.searchParams.set('num', String(Math.min(count, 10)));
  u.searchParams.set('gl', 'in');
  if (start && end) u.searchParams.set('sort', `date:r:${start.replace(/-/g, '')}:${end.replace(/-/g, '')}`);
  const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (r.status !== 200) return [];
  const j = await r.json();
  return (j?.items || []).map((x) => ({
    title: clean(x.title),
    url: x.link,
    snippet: clean(x.snippet),
    publisher: x.displayLink ? host(`https://${x.displayLink}`) : host(x.link),
    date: x.pagemap?.metatags?.[0]?.['article:published_time'] || null,
  }));
}

function fmtUS(ymd) {
  const [y, m, d] = ymd.split('-');
  return `${m}/${d}/${y}`;
}
