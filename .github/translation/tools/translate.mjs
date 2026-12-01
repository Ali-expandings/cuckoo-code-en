// Gemini client. Text in, text out: every answer is validated before it is stored.
import fs from 'node:fs';
import { validate } from './lib.mjs';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const EXIT_PAUSED = 75; // daily quota used up: progress is saved, the next run continues
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Quota extends Error {}
class Stall extends Error {} // the model does not answer: use another one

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

export async function call(key, model, system, items, { log = console.log, timeoutSec = 120, wait = sleep } = {}) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify({ items }) }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 16384, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' }, responseSchema: { type: 'OBJECT', required: ['items'], properties: { items: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'en'], properties: { id: { type: 'INTEGER' }, en: { type: 'STRING' } } } } } } },
  };
  const t0 = Date.now(), secs = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
  let net = 0, busy = 0;
  for (;;) {
    let r, txt;
    try {
      r = await fetch(`${API}/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutSec * 1000) });
      txt = await r.text();
    } catch (e) {
      log(`    ${model}: no answer (${e.name}) after ${secs()}`);
      if (++net >= 2) throw new Stall(`${model}: no answer twice`);
      await wait(3000); continue;
    }
    if (r.ok) {
      const d = JSON.parse(txt), c = d.candidates?.[0];
      try { return JSON.parse(c.content.parts.filter((p) => !p.thought).map((p) => p.text || '').join('')).items || []; } catch { log(`    ${model}: unusable answer, finish ${c?.finishReason || d.promptFeedback?.blockReason}, ${JSON.stringify(d.usageMetadata || {}).slice(0, 160)}`); return []; }
    }
    const brief = txt.replace(/\s+/g, ' ').slice(0, 220);
    if (r.status === 400 && /thinking/i.test(txt) && body.generationConfig.thinkingConfig) { delete body.generationConfig.thinkingConfig; log(`    ${model}: no thinking setting`); continue; }
    if (r.status === 429) {
      const ids = [...new Set(txt.match(/"quotaId":\s*"[^"]+"/g) || [])].join(' ');
      log(`    ${model}: 429 ${ids || brief}`);
      if (/PerDay/i.test(ids + txt) || /"quotaValue":\s*"0"|limit: 0\b/.test(txt) || ++busy >= 6) throw new Quota(`${model}: ${brief}`);
      const d = /"retryDelay":\s*"(\d+)/.exec(txt);
      await wait(((d ? Number(d[1]) : 20) + 2) * 1000); continue;
    }
    log(`    ${model}: HTTP ${r.status} ${brief}`);
    if (r.status >= 500) { if (++busy >= 4) throw new Stall(`${model}: HTTP ${r.status}`); await wait(5000 * 2 ** busy); continue; }
    if (r.status === 404 || r.status === 400) throw new Stall(`${model}: HTTP ${r.status}`);
    throw new Error(`${model}: HTTP ${r.status} ${brief}`);
  }
}

/** Fills memory for every pending unit. Returns units no model could translate correctly. */
export async function translateAll({ pending, memory, save, cfg, prompt, glossary, key, log = console.log, ask, wait = sleep }) {
  if (!pending.length) return { failed: [], paused: false };
  let models = ask ? ['mock'] : await pickModels(key, cfg.models);
  log(`Models available for this key: ${models.join(' > ')}`);
  const opt = { log, timeoutSec: cfg.callTimeoutSec ?? 120, wait };
  const doCall = ask || ((m, sys, it) => call(key, m, sys, it, opt));
  let quotaHit = false, stored = 0;
  if (!ask) { // one tiny question per model, so a dead one is never used for the real work
    const ok = [];
    for (const m of models) {
      const t = Date.now();
      try { const a = await call(key, m, prompt, [{ id: 0, kind: 'string', where: 'test', zh: '取消', keep: [] }], { ...opt, timeoutSec: 60 }); log(`  ${m}: ${((Date.now() - t) / 1000).toFixed(1)}s, "${a[0]?.en}"`); if (a[0]?.en) ok.push(m); } catch (e) { if (e instanceof Quota) quotaHit = true; else if (!(e instanceof Stall)) throw e; log(`  ${m}: not usable now (${e.message.slice(0, 160)})`); }
    }
    models = ok;
    if (!models.length) { if (quotaHit) return { failed: pending, paused: true }; throw new Error('No Gemini model answered the test question'); }
  }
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
        const w = last + gap - Date.now(); if (w > 0 && !ask) await wait(w); last = Date.now();
        try { ans = await doCall(m, sys, items); break; } catch (e) {
          if (e instanceof Quota) quotaHit = true; else if (!(e instanceof Stall)) throw e;
          log(`Leaving ${m}: ${e.message.slice(0, 200)}`); models = models.filter((x) => x !== m);
        }
      }
      const by = new Map(ans.map((a) => [a.id, a.en]));
      batch.forEach((u, n) => {
        let en = by.get(n);
        if (typeof en === 'string') en = masks[n].restore(en.trim());
        const why = validate(u.zh, en, cfg.keepTerms);
        if (why.length) failed.push({ ...u, why, bad: typeof en === 'string' ? en.slice(0, 2000) : '' }); else { memory[u.zh] = en; stored++; }
      });
      save();
      log(`  ${new Date().toISOString().slice(11, 19)} ${models[0] || ''} ${Math.min(i + batch.length, units.length)}/${units.length} sent, ${failed.length} to retry`);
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
  if (r.quota && !quotaHit && !stored) throw new Error('Every Gemini model stopped answering before a single text was translated');
  log(`Translated ${stored} texts`);
  return { failed: r.failed, paused: r.quota };
}
