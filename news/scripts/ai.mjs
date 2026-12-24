// AI calls built for free-tier limits: calls are spaced out, rate-limit and server errors wait and retry,
// a model whose daily quota is used up is skipped. Order: Gemini models → Groq models (free tier) → Grok (paid).
// Keys come only from environment variables (GitHub Actions secrets): GEMINI_API_KEY, optional GROQ_API_KEY, optional XAI_API_KEY.
import { sleep } from './feeds.mjs';

const GEMINI_MODELS = (process.env.GEMINI_MODELS || 'gemini-3.8-flash,gemini-3.5-flash-lite').split(',').map(s => s.trim()).filter(Boolean);
const GROQ_MODELS = (process.env.GROQ_MODELS || 'openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b').split(',').map(s => s.trim()).filter(Boolean);
const XAI_MODEL = process.env.XAI_MODEL || 'grok-4.3';
const MIN_GAP_MS = Number(process.env.AI_MIN_GAP_MS ?? 13000); // ~4–5 calls a minute keeps free RPM limits happy
const MAX_WAIT_MS = 180000;
const exhausted = new Set(); // models out of daily quota during this run

let last = 0;
async function pace() {
  const wait = last + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
}

class AIError extends Error {
  constructor(msg, { status = 0, retryMs = 0, daily = false } = {}) { super(msg); this.status = status; this.retryMs = retryMs; this.daily = daily; }
}

async function gemini(model, prompt, { temperature }) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature, maxOutputTokens: 16384 } }),
    signal: AbortSignal.timeout(180000)
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = body?.error?.message || `HTTP ${r.status}`;
    const retry = (body?.error?.details || []).find(d => d.retryDelay)?.retryDelay;
    const daily = r.status === 429 && /per ?day|PerDay|daily/i.test(JSON.stringify(body));
    // Retired model: skip it for the rest of the run and try the replacement Google names in the error.
    const gone = /no longer available|not found|is not supported|deprecated/i.test(msg) && [400, 404].includes(r.status);
    const next = msg.match(/models\/(gemini-[\w.-]+)/g)?.map(x => x.slice(7)).find(m => m !== model && !GEMINI_MODELS.includes(m));
    if (gone && next) GEMINI_MODELS.push(next);
    throw new AIError(`Gemini ${model}: ${msg}`, { status: r.status, retryMs: retry ? parseFloat(retry) * 1000 : 0, daily: daily || gone });
  }
  const text = (body.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  if (!text) throw new AIError(`Gemini ${model}: empty answer (${body.candidates?.[0]?.finishReason || body.promptFeedback?.blockReason || 'unknown'})`, { status: 502 });
  return text;
}

// Removes visible reasoning some open models print before the answer.
export const stripThinking = t => String(t).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

// Groq (keys start with gsk_): OpenAI-compatible API. Free plan is ~10 requests/min, 8k tokens/min and
// 100 requests/day per model, so a too-large request is retried with a smaller answer budget.
async function groq(model, prompt, { temperature }) {
  let maxTokens = 5500;
  for (let shrink = 0; ; shrink++) {
    const payload = { model, temperature, max_completion_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
    if (model.startsWith('openai/gpt-oss')) { payload.reasoning_effort = 'low'; payload.include_reasoning = false; }
    else payload.reasoning_format = 'hidden';
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180000)
    });
    const body = await r.json().catch(() => ({}));
    const msg = body?.error?.message || `HTTP ${r.status}`;
    const tooLarge = r.status === 413 || /request too large|reduce your message size/i.test(msg);
    if (tooLarge && shrink < 2) { maxTokens = Math.round(maxTokens * 0.7); continue; }
    if (!r.ok) {
      const daily = r.status === 429 && /per day|\(TPD\)|\(RPD\)/i.test(msg);
      const retryMs = (Number(r.headers.get('retry-after')) || parseFloat(msg.match(/try again in ([\d.]+)s/i)?.[1]) || 0) * 1000;
      throw new AIError(`Groq ${model}: ${msg}`, { status: tooLarge ? 400 : r.status, retryMs, daily });
    }
    const text = stripThinking(body.choices?.[0]?.message?.content || '');
    if (!text) throw new AIError(`Groq ${model}: empty answer (${body.choices?.[0]?.finish_reason || 'unknown'})`, { status: 502 });
    return text;
  }
}

async function grok(prompt, { temperature }) {
  const r = await fetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.XAI_API_KEY}` },
    body: JSON.stringify({ model: XAI_MODEL, temperature, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(180000)
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new AIError(`Grok: ${body?.error?.message || body?.error || `HTTP ${r.status}`}`, { status: r.status, retryMs: Number(r.headers.get('retry-after')) * 1000 || 0, daily: r.status === 402 });
  const text = body.choices?.[0]?.message?.content;
  if (!text) throw new AIError('Grok: empty answer', { status: 502 });
  return text;
}

function providers() {
  const list = [];
  if (process.env.GEMINI_API_KEY) for (const m of GEMINI_MODELS) list.push({ name: `gemini:${m}`, call: (p, o) => gemini(m, p, o) });
  if (process.env.GROQ_API_KEY) for (const m of GROQ_MODELS) list.push({ name: `groq:${m}`, call: (p, o) => groq(m, p, o) });
  if (process.env.XAI_API_KEY) list.push({ name: `grok:${XAI_MODEL}`, call: grok });
  return list;
}

export const hasAI = () => process.env.MOCK_AI === '1' || providers().length > 0;

// Returns { text, model }. Throws only when every provider failed after its retries.
export async function ask(prompt, { temperature = 0.7, attempts = 4, log = console.log } = {}) {
  if (process.env.MOCK_AI === '1') return { text: (await import('./mock-ai.mjs')).mock(prompt), model: 'mock' };
  const errors = [];
  for (const p of providers()) {
    if (exhausted.has(p.name)) continue;
    for (let i = 1; i <= attempts; i++) {
      await pace();
      try { return { text: await p.call(prompt, { temperature }), model: p.name }; }
      catch (e) {
        const status = e.status || 0;
        errors.push(`${p.name} try ${i}: ${e.message}`);
        log(`  ! ${p.name} try ${i}/${attempts}: ${e.message.slice(0, 200)}`);
        if (e.daily) { exhausted.add(p.name); break; }                       // quota gone for today: next model
        if ([400, 401, 403, 404].includes(status)) break;                     // bad key/model: retrying won't help
        if (i < attempts) await sleep(Math.min(MAX_WAIT_MS, Math.max(e.retryMs, 15000 * 2 ** (i - 1)))); // 15s, 30s, 60s …
      }
    }
  }
  throw new Error(`All AI providers failed:\n${errors.slice(-6).join('\n')}`);
}

// Pulls the first JSON object out of a model answer (tolerates ``` fences and chatter around it).
export function parseJSON(text) {
  const t = String(text).replace(/```(?:json)?/gi, '');
  const start = t.indexOf('{'); const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON in the answer');
  return JSON.parse(t.slice(start, end + 1));
}

export async function askJSON(prompt, opts = {}) {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    const { text, model } = await ask(i ? `${prompt}\n\nIMPORTANT: Your previous answer was not valid JSON. Reply with one valid JSON object only.` : prompt, opts);
    try { return { data: parseJSON(text), model }; } catch (e) { lastErr = e; (opts.log || console.log)(`  ! ${model} gave invalid JSON, asking again`); }
  }
  throw lastErr;
}
