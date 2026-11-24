// Free, no-key news baseline for the Big Moves explainer: date-scoped Google News
// RSS. Always runs (even with no WEB_SEARCH_API_KEY) and its results are merged
// with the pluggable web-search results. Never throws — returns [] on any error.
//
// Normalised to the same shape as websearch.mjs: [{ title, url, snippet, publisher, date }].

const UA = 'Mozilla/5.0 (compatible; MarketDashBot/1.0)';

const strip = (s) =>
  String(s || '')
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
};

/**
 * Google News RSS search, biased to [start, end] (YYYY-MM-DD) via the after:/before:
 * operators. Returns up to `max` items, newest first.
 */
export async function googleNews(query, { start, end, max = 10 } = {}) {
  const q = `${query}${start ? ` after:${start}` : ''}${end ? ` before:${end}` : ''}`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(20_000) });
    if (r.status !== 200) return [];
    const xml = await r.text();
    const out = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1];
      const link = strip(tag(block, 'link'));
      if (!link) continue;
      const rawTitle = strip(tag(block, 'title'));
      const srcMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
      const publisher = srcMatch ? strip(srcMatch[1]) : null;
      // Google News titles are "Headline - Publisher" — trim the trailing publisher.
      const title = publisher && rawTitle.endsWith(` - ${publisher}`) ? rawTitle.slice(0, -(publisher.length + 3)).trim() : rawTitle;
      const pub = strip(tag(block, 'pubDate'));
      const date = pub ? new Date(pub).toISOString().slice(0, 10) : null;
      out.push({ title, url: link, snippet: title, publisher: publisher || 'Google News', date });
      if (out.length >= max) break;
    }
    return out;
  } catch {
    return [];
  }
}
