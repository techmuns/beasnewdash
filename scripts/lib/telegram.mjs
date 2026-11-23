// Public Telegram reading — no auth. One message per embed page:
//   https://t.me/<channel>/<id>?embed=1
// Adapted from Glow-Central-Research scripts/lib/telegram.mjs. A matching
// data-post proves the message exists; otherwise it's missing/error.
import { sleep } from './config.mjs';

const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };

export function decodeEntities(value) {
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, entity) => {
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    if (entity[0] !== '#') return named[entity.toLowerCase()] ?? all;
    const n = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
  });
}

function balancedClassContent(html, wanted) {
  const tags = /<([a-z][\w-]*)\b[^>]*>/gi;
  let found;
  while ((found = tags.exec(html))) {
    const cls = (/\bclass\s*=\s*["']([^"']*)["']/i.exec(found[0])?.[1] || '').split(/\s+/);
    if (!cls.includes(wanted)) continue;
    const start = tags.lastIndex;
    const balanced = new RegExp(`<(/?)${found[1]}\\b[^>]*>`, 'gi');
    balanced.lastIndex = start;
    let depth = 1;
    let end;
    while ((end = balanced.exec(html))) {
      depth += end[1] ? -1 : 1;
      if (!depth) return html.slice(start, end.index);
    }
    return null;
  }
  return null;
}

function plain(html) {
  if (html == null) return null;
  return (
    decodeEntities(
      html
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<br\s*\/?\s*>/gi, '\n')
        .replace(/<\/(?:p|div|blockquote)>/gi, '\n')
        .replace(/<[^>]*>/g, '')
    ).trim() || null
  );
}

/** Parse one embed HTML for channel/id. Returns { state, post? , reason? }. */
export function parseEmbed(html, channel, id) {
  if (!html.includes(`data-post="${channel}/${id}"`)) {
    const error = plain(balancedClassContent(html, 'tgme_widget_message_error'));
    return { state: error === 'Post not found' ? 'missing' : 'error', reason: error || 'no matching embed' };
  }
  const anchor = new RegExp(`data-post\\s*=\\s*["']${channel}/${id}["']`).exec(html);
  const body = html.slice(anchor.index + anchor[0].length).split(/\bdata-post\s*=/)[0];
  const timeTag = body.match(/<time\b[^>]*>/i)?.[0];
  const datetime = timeTag ? /datetime="([^"]+)"/i.exec(timeTag)?.[1] : null;
  const publishedAt = datetime && Number.isFinite(Date.parse(datetime)) ? new Date(datetime).toISOString() : null;
  const text = plain(balancedClassContent(body, 'tgme_widget_message_text'));
  return { state: 'post', post: { id, url: `https://t.me/${channel}/${id}`, text, publishedAt } };
}

export async function fetchPost(channel, id) {
  try {
    const r = await fetch(`https://t.me/${channel}/${id}?embed=1`, { headers: UA, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { state: 'error', reason: `HTTP ${r.status}` };
    return parseEmbed(await r.text(), channel, id);
  } catch (e) {
    return { state: 'error', reason: e.message };
  }
}

/**
 * Find the latest message id on a public channel, tolerant of deletion gaps.
 * Windowed existence: a region is "alive" if any of [id..id+W] exists.
 */
export async function findLatestId(channel, { start = 5000, ceiling = 400000, W = 40 } = {}) {
  const alive = async (id) => {
    for (let k = 0; k <= W; k++) {
      const e = await fetchPost(channel, id + k);
      if (e.state === 'post') return true;
      await sleep(30);
    }
    return false;
  };
  if (!(await alive(start))) return null;
  let lo = start;
  let hi = start * 2;
  while (hi < ceiling && (await alive(hi))) {
    lo = hi;
    hi *= 2;
  }
  while (hi - lo > W) {
    const mid = Math.floor((lo + hi) / 2);
    if (await alive(mid)) lo = mid;
    else hi = mid;
  }
  let maxId = lo;
  for (let i = lo; i < lo + 2 * W; i++) {
    const e = await fetchPost(channel, i);
    if (e.state === 'post') maxId = i;
    await sleep(25);
  }
  return maxId;
}
