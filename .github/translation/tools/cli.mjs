#!/usr/bin/env node
// node cli.mjs <command> <upstream folder>
//   status    what is new, and which comparisons depend on Chinese text
//   translate fill i18n/memory.json for new texts (needs GEMINI_API_KEY)
//   apply     write the English source into the folder
//   verify    prove that only texts changed: verify <original> <translated>
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';
import { translateAll, EXIT_PAUSED } from './translate.mjs';

const HOME = path.resolve(import.meta.dirname, '..');
const J = (f) => JSON.parse(fs.readFileSync(path.join(HOME, f), 'utf8'));
const cfg = J('config.json'), rules = J('i18n/rules.json'), glossary = J('i18n/glossary.json');
const MEM = process.env.CUCKOO_MEMORY || path.join(HOME, 'i18n/memory.json');
const memory = fs.existsSync(MEM) ? JSON.parse(fs.readFileSync(MEM, 'utf8')) : {};
const save = () => fs.writeFileSync(MEM, JSON.stringify(Object.fromEntries(Object.entries(memory).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n');
const [, , cmd, dir, dir2] = process.argv;
const root = path.resolve(dir || '.');
const read = (r, f) => fs.readFileSync(path.join(r, f), 'utf8');
const [GH_OWNER, GH_REPO] = (process.env.GITHUB_REPOSITORY || '/').split('/');
const OWNER = GH_OWNER || cfg.owner, REPO = GH_REPO || cfg.repo;
const report = [];
const warn = (m) => { report.push(m); console.log('::warning::' + m); };
const die = (m) => { console.error('::error::' + m); process.exit(1); };

function scan(r) {
  const files = L.listFiles(r, cfg);
  const matchers = L.findMatchers(r, files);
  const units = new Map();
  for (const f of files) {
    const t = read(r, f);
    if (L.HAN.test(t)) L.transformFile(f, t, (b, m) => { if (!units.has(b)) units.set(b, m); return b; }, {});
  }
  // Decide every comparison. Unknown ones fall back to behaviour over language: they stay Chinese.
  const keep = new Set(), extend = [], list = [];
  for (const m of matchers) {
    const known = rules.matchers.find((k) => k.file === m.file && k.text === m.text);
    let action;
    if (known) action = known.action;
    else if (m.value !== null && L.SELECTOR.test(m.value)) action = 'keep';
    else if (m.value !== null) {
      const c = L.core(m.value).body;
      const same = units.has(c) ? countUses(r, files, c) : 0;
      const other = [...units.keys()].filter((u) => u !== c && u.includes(c));
      if (same > 1 && !other.length) action = 'translate-consistently';
      else { action = 'keep'; if (other.length) { m.hits = other; if (other.length <= 6) other.forEach((o) => keepText.add(o)); } if (!/^(===|case)$/.test(m.why) || other.length) m.unknown = true; }
    } else {
      const re = toRe(m.text);
      const hits = re ? [...units.keys()].filter((u) => re.test(u)) : [];
      m.hits = hits;
      if (hits.length && hits.length <= 6 && m.why === 'test') { action = 'extend'; extend.push({ ...m, hits }); } else { action = 'keep'; m.unknown = true; }
    }
    if (action === 'keep') keep.add(m.file + ':' + m.pos);
    list.push({ ...m, action, known: !!known });
  }
  return { files, units, matchers: list, keep, extend };
}
const keepText = new Set();
function toRe(t) { const m = /^\/([\s\S]*)\/([a-z]*)$/.exec(t); try { return new RegExp(m[1], m[2].replace(/[gy]/g, '')); } catch { return null; } }
function countUses(r, files, body) {
  let n = 0;
  for (const f of files) { const t = read(r, f); if (t.includes(body.split('\n')[0])) L.transformFile(f, t, (b) => { if (b === body) n++; return b; }, {}); }
  return n;
}
const keepNodeFor = (f, keep) => (n) => keep.has(f + ':' + n.getStart(n.getSourceFile()));

function pendingOf(s) {
  const need = new Map();
  for (const f of s.files) {
    const t = read(root, f);
    if (L.HAN.test(t)) L.transformFile(f, t, (b, m) => { if (!keepText.has(b) && !need.has(b)) need.set(b, m); return b; }, { keepNode: keepNodeFor(f, s.keep) });
  }
  return [...need].filter(([b]) => !(b in memory)).map(([zh, meta]) => ({ zh, meta }));
}

function applyPatches(list, hard) {
  for (const p of list) {
    const abs = path.join(root, p.file);
    let t = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    const fill = (x) => x.replaceAll('%OWNER%', OWNER).replaceAll('%REPO%', REPO);
    if (t === null || !t.includes(p.find)) { (hard ? die : warn)(`Patch "${p.why}" no longer fits ${p.file}`); continue; }
    fs.writeFileSync(abs, t.split(p.find).join(fill(p.replace)));
  }
}
function brand() {
  const f = path.join(root, 'package.json'), j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const owner = OWNER, repo = REPO;
  if (!j.build?.publish?.[0] || !j.build.win || !j.build.mac || !j.build.nsis || !j.build.appId) die('package.json build section changed shape: refusing to build, updates would point to the Chinese app');
  if (process.env.EN_VERSION) j.version = process.env.EN_VERSION.replace(/^v/, '');
  j.name = 'cuckoo-code-en'; j.description = 'Desktop AI agent that runs the commands and tool calls in AI replies locally (English build)';
  j.repository = { type: 'git', url: `git+https://github.com/${owner}/${repo}.git` }; j.homepage = `https://github.com/${owner}/${repo}#readme`; j.bugs = { url: `https://github.com/${owner}/${repo}/issues` };
  j.build.appId = 'com.cuckoo.cuckoo-code-en'; j.build.productName = 'Cuckoo-Code-EN';
  j.build.publish = [{ provider: 'github', owner, repo }];
  j.build.win.artifactName = 'cuckoo-code-en-win-v${version}-${arch}.${ext}'; j.build.nsis.artifactName = 'cuckoo-code-en-win-v${version}.${ext}'; j.build.mac.artifactName = 'cuckoo-code-en-mac-v${version}-${arch}.${ext}';
  j.build.mac.identity = '-'; j.build.mac.hardenedRuntime = false; j.build.mac.gatekeeperAssess = false; // ad-hoc signature, no Apple account
  delete j.scripts.prepare;
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
  const lf = path.join(root, 'package-lock.json'), l = JSON.parse(fs.readFileSync(lf, 'utf8'));
  l.name = j.name; l.version = j.version; if (l.packages?.['']) l.packages[''].version = j.version; if (l.packages?.['']) l.packages[''].name = j.name;
  fs.writeFileSync(lf, JSON.stringify(l, null, 2) + '\n');
  if (/wangyongpeng90/.test(JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')).build))) die('build section still points to the original repo');
}

const used = new Set(fs.existsSync(path.join(root, 'src')) ? L.usedDocs(root) : []);
const APP = { test: (f) => /^(src|scripts|templates)\//.test(f) || used.has(f) }; // texts inside the app must all be translated; documents may lag behind
/** README of the app: upstream's own English README, our download links, credit on top. */
function readme() {
  const src = path.join(root, 'README.en.md');
  if (!fs.existsSync(src)) { warn('Upstream has no English README any more'); return; }
  const up = cfg.upstream, me = `${OWNER}/${REPO}`;
  let t = fs.readFileSync(src, 'utf8');
  t = t.split('\n').filter((l) => !/codecov|actions\/workflow|^English \||^\[Download the latest release\]/.test(l)).join('\n');
  t = t.split(up).join(me).replace(/blob\/master/g, 'blob/main').replace('cd cuckoo-code\n', `cd ${REPO}\n`).replace(/\[记忆\]xxx/g, '[Memory]xxx');
  t = t.replace(/## Build and Release\n[\s\S]*?\n---/, `## Build and Release\n\n- Releases follow the original project: each new version is built for Windows and macOS by GitHub Actions and published to [Releases](https://github.com/${me}/releases)\n- Local builds: \`npm run build:win:local\` or \`npm run build:mac:local\`, output in \`dist/\`\n\n---`);
  const head = fs.readFileSync(path.join(HOME, 'README.head.md'), 'utf8').replaceAll('%ME%', me).replaceAll('%UP%', up);
  t = t.replace(/(<\/p>\n)/, `$1\n${head}\n`);
  t = t.replace(/\n{4,}/g, '\n\n');
  if (!t.includes(`https://github.com/${up}`)) die('README lost the credit to the original project');
  t = t.replace(/\n## Acknowledgements\n/, `\n## Acknowledgements\n\n- [wangyongpeng90](https://github.com/wangyongpeng90) and the [Cuckoo Code](https://github.com/${up}) contributors, who made this app\n`).replace(/(made this app\n)\n+- /, '$1- ');
  fs.writeFileSync(path.join(root, 'README.md'), t);
}

if (cmd === 'status' || cmd === 'translate') {
  const s = scan(root), pending = pendingOf(s);
  console.log(`Files ${s.files.length} | texts ${s.units.size} | already translated ${s.units.size - pending.length} | new ${pending.length} (${pending.reduce((a, u) => a + u.zh.length, 0)} characters)`);
  for (const m of s.matchers) { console.log(`  ${m.action.padEnd(22)} ${m.file}:${m.line} ${m.text.slice(0, 90).replace(/\n/g, '\\n')}`); if (m.unknown && !m.known) warn(`New comparison with Chinese text kept as is: ${m.file}:${m.line} ${m.text.slice(0, 90)}`); }
  if (cmd === 'translate') {
    const mock = process.env.CUCKOO_MOCK;
    if (pending.length && !mock && !process.env.GEMINI_API_KEY) die('GEMINI_API_KEY is not set');
    const ask = mock && (async (_m, _s, items) => items.map((i) => ({ id: i.id, en: pseudo(i.zh) })));
    const r = await translateAll({ pending, memory, save, cfg, prompt: fs.readFileSync(path.join(HOME, 'prompts/translate.md'), 'utf8'), glossary, key: process.env.GEMINI_API_KEY, ask });
    save();
    if (r.failed.length) fs.writeFileSync(path.join(HOME, 'i18n/failed.json'), JSON.stringify(r.failed, null, 1) + '\n'); else fs.rmSync(path.join(HOME, 'i18n/failed.json'), { force: true });
    if (r.paused) { console.log(`Quota used up. ${r.failed.length} texts left; the next run continues from here.`); process.exit(EXIT_PAUSED); }
    const left = r.failed.filter((u) => APP.test(u.meta.file)).length;
    if (left > (cfg.maxUntranslated ?? 0)) die(`${left} texts could not be translated correctly, see i18n/failed.json`);
    if (left) warn(`${left} texts stay Chinese in this build, see i18n/failed.json`);
  }
} else if (cmd === 'apply') {
  const s = scan(root);
  applyPatches(rules.patches, false);
  const s2 = scan(root); // positions moved if a patch changed a file
  for (const f of s2.files) {
    const t = read(root, f);
    if (!L.HAN.test(t)) continue;
    let o = L.transformFile(f, t, (b) => (keepText.has(b) ? null : memory[b] ?? null), { keepNode: keepNodeFor(f, s2.keep) });
    const bad = /\.(tsx?|mjs|cjs|js)$/.test(f) ? L.syntaxErrors(f, o) : [];
    if (bad.length) die(`${f}: ${bad[0]}`);
    for (const x of s2.extend.filter((e) => e.file === f)) { // our own error text is tested by this regex: let it match the English too
      const re = toRe(x.text);
      const add = x.hits.map((h) => memory[h]).filter((en) => en && !re.test(en)).map((en) => en.split(/<x\d+\/>/).sort((a, b) => b.length - a.length)[0].trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
      if (add.length) { const m = /^\/([\s\S]*)\/([a-z]*)$/.exec(x.text); o = o.split(x.text).join(`/${m[1]}|${add.join('|')}/${m[2]}`); }
    }
    fs.writeFileSync(path.join(root, f), o);
  }
  applyPatches(rules.brandPatches, true);
  brand();
  readme();
  for (const f of cfg.remove) if (f !== 'README.md') fs.rmSync(path.join(root, f), { recursive: true, force: true });
  const docs = path.join(root, 'docs');
  if (fs.existsSync(docs)) (function prune(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), rel = path.relative(root, p).split(path.sep).join('/');
      if (d === docs && cfg.keepDocs.includes(e.name)) continue;
      if (e.isDirectory()) { prune(p); if (!fs.readdirSync(p).length) fs.rmdirSync(p); } else if (!used.has(rel)) fs.rmSync(p);
    }
  })(docs);
  fs.copyFileSync(path.join(HOME, 'LICENSE'), path.join(root, 'LICENSE')); // upstream ships only the short notice
  console.log('applied');
} else if (cmd === 'verify') {
  const tr = path.resolve(dir2), files = L.listFiles(root, cfg);
  const patched = new Set([...rules.patches, ...rules.brandPatches].map((p) => p.file));
  const s = scan(root), ext = new Set(s.extend.map((e) => e.file));
  const ok = new Set(); for (const v of Object.values(memory)) ok.add(v);
  let n = 0, left = [];
  for (const f of files) {
    const a = read(root, f);
    if (!fs.existsSync(path.join(tr, f))) die('file lost: ' + f);
    const b = read(tr, f);
    if (a === b && !L.HAN.test(a)) continue;
    n++;
    if (/\.(tsx?|mjs|cjs|js)$/.test(f)) {
      if (L.syntaxErrors(f, b).length) die(`${f} no longer parses`);
      if (!patched.has(f) && !ext.has(f) && L.shape(f, a) !== L.shape(f, b)) die(`${f}: code changed, not only text`);
    }
    left.push(...L.leftovers(f, b));
  }
  const bad = left.filter((u) => APP.test(u.file) && !L.SELECTOR.test(u.text) && !keepText.has(u.text) && !s.matchers.some((m) => m.action === 'keep' && m.value && L.core(m.value).body === u.text));
  console.log(`Verified ${n} files: only texts changed. Chinese texts left on purpose: ${left.length - bad.length}.`);
  if (bad.length) { bad.slice(0, 20).forEach((u) => console.log(`  ${u.file}:${u.line} ${u.text.slice(0, 80)}`)); if (bad.length > (cfg.maxUntranslated ?? 0)) die(`${bad.length} Chinese texts still visible`); }
} else if (cmd === 'tests') { // tests <baseline.json> <english.json>: only wording checks may newly fail
  const F = (f) => { const m = new Map(); const d = JSON.parse(fs.readFileSync(f, 'utf8')); if (!d.numTotalTests) die('no tests ran'); for (const t of d.testResults) { const name = t.name.split('/test/').pop(); if (t.status === 'failed' && !t.assertionResults.length) m.set(name, t.message || 'file failed to load'); for (const a of t.assertionResults) if (a.status === 'failed') m.set(name + ' > ' + a.fullName, a.failureMessages.join('\n')); } return m; };
  const b = F(dir), e = F(dir2), fresh = [...e].filter(([k]) => !b.has(k));
  const real = fresh.filter(([, msg]) => {
    if (L.HAN.test(msg.split('\n    at ')[0]) && /AssertionError/.test(msg)) return false;
    const m = /(\/[^\s:()]*\/test\/[^\s:()]+):(\d+):\d+/.exec(msg);
    if (!m || !/AssertionError/.test(msg) || !fs.existsSync(m[1])) return true;
    return !L.HAN.test(fs.readFileSync(m[1], 'utf8').split('\n').slice(Number(m[2]) - 1, Number(m[2]) + 3).join('\n'));
  });
  console.log(`Tests: ${fresh.length} fail only because they expect Chinese wording: ${fresh.length - real.length}. Real new failures: ${real.length}`);
  if (real.length) { real.forEach(([k, m]) => console.log('  ' + k + '\n    ' + m.split('\n')[0].slice(0, 200))); die('translation broke a test'); }
} else die('commands: status | translate | apply | verify | tests');
if (report.length && process.env.REPORT_FILE) fs.appendFileSync(process.env.REPORT_FILE, report.map((r) => '- ' + r).join('\n') + '\n');

function pseudo(zh) { // fake English for tests of the machinery: keeps every protected token
  const P = { '，': ', ', '。': '. ', '：': ': ', '（': ' (', '）': ') ', '；': '; ', '！': '! ', '？': '? ', '、': ', ', '“': '"', '”': '"', '「': '"', '」': '"', '【': '[', '】': ']', '《': '"', '》': '"', '～': '~', '／': '/', '＋': '+', '　': ' ' };
  return zh.replace(/[㐀-鿿豈-﫿]+/g, (m) => 'Zq' + 'a'.repeat(Math.min(m.length, 8))).replace(/[　-〿＀-￯]/g, (c) => P[c] ?? '').split('\n').map((l, i) => l).join('\n').trim();
}
