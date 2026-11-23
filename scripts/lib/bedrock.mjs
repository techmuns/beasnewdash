// Shared Amazon Bedrock caller — the Converse REST API over plain fetch with a
// Bearer API key, a model-fallback chain and a patient retry loop. Adapted from
// techmuns/paramemo scripts/gha-generate.mjs callBedrock().
//
// Secrets / vars (GitHub Actions):
//   BEDROCK_API_KEY   Bearer token (starts "ABSK..."). Required — absent => NotConfigured.
//   BEDROCK_REGION    default "us-east-1" (AWS_REGION also honoured)
//   BEDROCK_MODEL_IDS comma-separated Claude model-id fallback chain (env-overridable
//                     because the exact enabled model depends on the account)

export class BedrockNotConfigured extends Error {
  constructor() {
    super('BEDROCK_API_KEY not set — AI step skipped');
    this.name = 'BedrockNotConfigured';
    this.notConfigured = true;
  }
}

export function bedrockConfigured() {
  return !!process.env.BEDROCK_API_KEY;
}

const REGION = process.env.BEDROCK_REGION || process.env.AWS_REGION || 'us-east-1';
const MODELS = (
  process.env.BEDROCK_MODEL_IDS ||
  'anthropic.claude-sonnet-5,us.anthropic.claude-sonnet-5,us.anthropic.claude-sonnet-4-5-20250929-v1:0,us.anthropic.claude-3-5-sonnet-20241022-v2:0'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One Bedrock Converse call. Returns { text, model }. Throws BedrockNotConfigured
 * when no key is set so callers can degrade gracefully; throws a plain Error only
 * after the whole fallback chain is exhausted across several waves.
 *
 * @param {{system:string, user:string, maxTokens?:number, rounds?:number}} opts
 */
export async function callBedrock({ system, user, maxTokens = 1200, rounds = 4 }) {
  const key = process.env.BEDROCK_API_KEY;
  if (!key) throw new BedrockNotConfigured();

  const body = JSON.stringify({
    system: [{ text: system }],
    messages: [{ role: 'user', content: [{ text: user }] }],
    inferenceConfig: { temperature: 0, maxTokens },
  });

  let lastErr = '';
  for (let round = 0; round < rounds; round++) {
    for (const model of MODELS) {
      try {
        const res = await fetch(
          `https://bedrock-runtime.${REGION}.amazonaws.com/model/${encodeURIComponent(model)}/converse`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
            body,
            signal: AbortSignal.timeout(120_000),
          }
        );
        if (res.status === 429 || res.status >= 500) {
          lastErr = `HTTP ${res.status} (busy)`;
          continue; // busy — next model / next wave
        }
        if ([400, 403, 404].includes(res.status)) {
          lastErr = `HTTP ${res.status} ${(await res.text()).slice(0, 160)}`;
          continue; // this model unusable — next id
        }
        if (res.status !== 200) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
        const data = await res.json();
        const parts = data?.output?.message?.content;
        const text = Array.isArray(parts) ? parts.map((p) => p?.text || '').join('') : '';
        if (text) return { text, model };
        lastErr = 'empty response';
      } catch (e) {
        lastErr = `network: ${e.message}`;
      }
    }
    if (round < rounds - 1) {
      console.log(`  bedrock: all models busy (${lastErr}); waiting 30s…`);
      await sleep(30_000);
    }
  }
  throw new Error(`Bedrock exhausted after ${rounds} waves — last: ${lastErr}`);
}

/** Parse a JSON array/object out of a model reply, tolerating ```json fences. */
export function parseJsonReply(text) {
  if (!text) return null;
  const cleaned = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    // last resort: first {...} or [...] block
    const m = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}
