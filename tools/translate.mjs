// Gemini client. Text in, text out: every answer is validated before it is stored.
import fs from 'node:fs';
import { validate } from './lib.mjs';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const EXIT_PAUSED = 75; // daily quota used up: progress is saved, the next run continues
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Quota extends Error {}

/** Long HTML tags are swapped for <y0/> so the model cannot damage them. */
export function mask(s) {
  const t = [];
  const out = s.replace(/<\/?[a-zA-Z][\w-]*(?:"[^"]*"|'[^']*'|[^<>"'])*>/g, (m) => (/^<x\d+\/>$/.test(m) || /[㐀-鿿]/.test(m) || m.length < 12 ? m : `<y${t.push(m) - 1}/>`));
  return { out, restore: (en) => en.replace(/<y(\d+)\/>/g, (m, i) => t[i] ?? m) };
}
export function mustKeep(s) {
  return [...new Set([...(s.match(/<[xy]\d+\/>/g) || []), ...(s.match(/\{\{?\w+\}?\}/g) || []), ...(s.match(/`[^`\n]+`/g) || []).filter((x) => !/[㐀-鿿]/.test(x)),
    ...(s.match(/https?:\/\/[\w./?=&%#:@~+-]+/g) || []),
    ...(s.replace(/<[xy]\d+\/>/g, '').match(/(?<![\w-])--?[a-z][\w-]+|[A-Za-z_$][\w$]*(?:[._/-][\w$]+)+|[a-z]+[A-Z]\w*|[A-Z][A-Z0-9]*_[A-Z0-9_]+/g) || [])])];
}

async function pickModels(key, wanted) {
  const r = await fetch(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error(`Gemini key check failed: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  const have = new Set((await r.json()).models.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace('models/', '')));
  const use = wanted.filter((m) => have.has(m));
  if (!use.length) throw new Error(`None of the models in config.json exist any more (${wanted.join(', ')}). Available: ${[...have].filter((m) => /gemini/.test(m)).join(', ')}`);
  return use;
}

async function call(key, model, system, items) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify({ items }) }] }],
    generationConfig: { temperature: 0.1, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' }, responseSchema: { type: 'OBJECT', required: ['items'], properties: { items: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'en'], properties: { id: { type: 'INTEGER' }, en: { type: 'STRING' } } } } } } },
  };
  for (let a = 0; ; a++) {
    let r, txt;
    try {
      r = await fetch(`${API}/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(240000) });
      txt = await r.text();
    } catch (e) { if (a >= 4) throw e; await sleep(5000 * 2 ** a); continue; }
    if (r.ok) {
      const c = JSON.parse(txt).candidates?.[0];
      try { return JSON.parse(c.content.parts.filter((p) => !p.thought).map((p) => p.text || '').join('')).items || []; } catch { return []; } // cut off or blocked: units are retried smaller
    }
    if (r.status === 429) {
      if (/PerDay/i.test(txt) || a >= 6) throw new Quota(`${model}: ${txt.slice(0, 200)}`);
      const d = /"retryDelay":\s*"(\d+)/.exec(txt);
      await sleep(((d ? Number(d[1]) : 20) + 2) * 1000); continue;
    }
    if (r.status === 400 && /thinking/i.test(txt) && body.generationConfig.thinkingConfig) { delete body.generationConfig.thinkingConfig; continue; }
    if (r.status >= 500 && a < 5) { await sleep(5000 * 2 ** a); continue; }
    throw new Error(`${model}: HTTP ${r.status} ${txt.slice(0, 300)}`);
  }
}

/** Fills memory for every pending unit. Returns units no model could translate correctly. */
export async function translateAll({ pending, memory, save, cfg, prompt, glossary, key, log = console.log, ask }) {
  if (!pending.length) return { failed: [], paused: false };
  let models = ask ? ['mock'] : await pickModels(key, cfg.models);
  log(`Models available for this key: ${models.join(' > ')}`);
  const doCall = ask || ((m, sys, it) => call(key, m, sys, it));
  const gap = (cfg.secondsBetweenCalls ?? 7) * 1000;
  let last = 0;
  // one attempt over a set of units; returns those still failing, with reasons
  async function pass(units, size, getModel) {
    const failed = [];
    for (let i = 0, batch; i < units.length; i += batch.length) {
      batch = []; let chars = 0;
      while (i + batch.length < units.length && batch.length < size && chars < cfg.batchChars) { const u = units[i + batch.length]; batch.push(u); chars += u.zh.length; }
      const masks = batch.map((u) => mask(u.zh));
      const items = batch.map((u, n) => ({ id: n, kind: u.meta.kind, where: u.meta.file, zh: masks[n].out, keep: mustKeep(masks[n].out), ...(u.why ? { your_last_answer_was_rejected_because: u.why.join('; '), your_last_answer: u.bad } : {}) }));
      const terms = Object.entries(glossary).filter(([z]) => batch.some((u) => u.zh.includes(z)));
      const sys = prompt + (terms.length ? '\n\n## Glossary for this batch (always use these)\n' + terms.map(([z, e]) => `- ${z} = ${e}`).join('\n') : '');
      let ans;
      for (;;) {
        const m = getModel();
        if (!m) return { failed: failed.concat(units.slice(i)), quota: true };
        const w = last + gap - Date.now(); if (w > 0 && !ask) await sleep(w); last = Date.now();
        try { ans = await doCall(m, sys, items); break; } catch (e) {
          if (!(e instanceof Quota)) throw e;
          log(`Daily quota reached for ${m}, switching model.`); models = models.filter((x) => x !== m);
        }
      }
      const by = new Map(ans.map((a) => [a.id, a.en]));
      batch.forEach((u, n) => {
        let en = by.get(n);
        if (typeof en === 'string') en = masks[n].restore(en.trim());
        const why = validate(u.zh, en, cfg.keepTerms);
        if (why.length) failed.push({ ...u, why, bad: typeof en === 'string' ? en.slice(0, 2000) : '' }); else memory[u.zh] = en;
      });
      save();
      log(`  ${Math.min(i + batch.length, units.length)}/${units.length} sent, ${failed.length} to retry`);
    }
    return { failed, quota: false };
  }
  let r = await pass(pending, cfg.batchSize, () => models[0]);
  const ladder = [[12, 0], [4, 0], [1, 0], [1, 1], [1, 2]];
  for (const [size, idx] of ladder) {
    if (r.quota || !r.failed.length) break;
    log(`Retrying ${r.failed.length} rejected units, ${size} at a time`);
    r = await pass(r.failed, size, () => models[Math.min(idx, models.length - 1)]);
  }
  return { failed: r.failed, paused: r.quota };
}
