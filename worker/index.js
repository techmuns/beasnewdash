// Cloudflare Worker for beasnewdash.
//
// The dashboard is a static SPA built to ./dist. This Worker serves those
// assets and exposes ONE tiny live route, GET /api/health, which echoes the
// freshness of the committed data. Later phases (bulk deals, the ">5% move"
// explainer, etc.) can slot additional /api/* routes in here without changing
// the static-first first-paint: the dashboard loads committed JSON from
// dist/data/* and never depends on this Worker being up.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      let generatedAt = null;
      try {
        const metaReq = new Request(new URL("/data/metadata.json", url.origin));
        const res = await env.ASSETS.fetch(metaReq);
        if (res.ok) generatedAt = (await res.json())?.generatedAt ?? null;
      } catch {
        /* non-fatal — health still returns ok */
      }
      return json({ ok: true, generatedAt, now: new Date().toISOString() });
    }

    // Everything else is the static dashboard (SPA fallback handled by the
    // assets binding's not_found_handling).
    return env.ASSETS.fetch(request);
  },
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
