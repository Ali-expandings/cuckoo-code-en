// Finds every Chinese string a user or the AI can see, and puts English back.
// The translation model never sees or edits code: it only receives plain text units.
import ts from 'typescript';
import * as parse5 from 'parse5';
import fs from 'node:fs';
import path from 'node:path';

export const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
export const CJK = /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/;

export function listFiles(root, cfg) {
  const out = [];
  const skip = cfg.skip.map((s) => new RegExp(s));
  for (const inc of cfg.include) {
    const abs = path.join(root, inc);
    if (!fs.existsSync(abs)) continue;
    if (fs.statSync(abs).isFile()) { out.push(inc); continue; }
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); continue; }
        if (/\.(ts|tsx|mts|cts|js|mjs|cjs|jsx|html|css|md|json)$/.test(e.name)) out.push(path.relative(root, p).split(path.sep).join('/'));
      }
    })(abs);
  }
  return [...new Set([...out, ...usedDocs(root)])].filter((f) => !skip.some((r) => r.test(f)));
}
/** Documents outside src that the app's own code imports: they are part of the app. */
export function usedDocs(root) {
  const found = new Set();
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'vendor') walk(p); continue; }
      if (!CODE.test(e.name)) continue;
      for (const m of fs.readFileSync(p, 'utf8').matchAll(/(?:from|import|require\()\s*['"](\.[^'"]+\.(?:md|txt|json))['"]/g)) {
        const t = path.resolve(d, m[1]);
        const rel = path.relative(root, t).split(path.sep).join('/');
        if (fs.existsSync(t) && !rel.startsWith('src/') && !rel.startsWith('..') && !/^package(-lock)?\.json$/.test(rel)) found.add(rel);
      }
    }
  })(path.join(root, 'src'));
  return [...found];
}

// ---------- unit helpers ----------
const ph = (i) => `<x${i}/>`;
/** Split surrounding whitespace off: the model only sees the trimmed core. */
export function core(text) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  return { lead: m[1], body: m[2], tail: m[3] };
}
/** tr(body, meta) -> English or null (null = leave the original bytes untouched). */
function translated(text, meta, tr) {
  const { lead, body, tail } = core(text);
  if (!HAN.test(body)) return null;
  if (isCode(body, meta.kind)) { // a script stored in a string: only the words inside it are translated
    const out = transformCode('inline.js', body.replace(/<x(\d+)\/>/g, '__X$1__'), (b, m) => tr(b, { ...m, file: meta.file, line: meta.line })).replace(/__X(\d+)__/g, '<x$1/>');
    return lead + out + tail;
  }
  const en = tr(body, meta);
  return en == null ? null : lead + en + tail;
}

/** Whole scripts kept in strings (injected code, generated shims). Chinese prose never passes: it does not parse. */
export function isCode(body, kind) {
  if (!/^(string|template|concat)$/.test(kind) || !/=>|\bfunction\b|\b(?:const|let|var)\s+\w+\s*=|\bthrow new\b|\w\(.*\);?\s*$/m.test(body) || !/[;{}]/.test(body)) return false;
  return syntaxErrors('inline.js', body.replace(/<x(\d+)\/>/g, '__X$1__')).length === 0;
}

// ---------- TypeScript / JavaScript ----------
function scriptKind(file) {
  return /x$/.test(file) ? ts.ScriptKind.TSX : /\.(ts|mts|cts)$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
}
export function parseCode(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
}
function flattenPlus(n, out = []) {
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) { flattenPlus(n.left, out); out.push(n.right); } else out.push(n);
  return out;
}
const isText = (n) => ts.isStringLiteralLike(n) || ts.isTemplateExpression(n);
function quote(s, q) {
  const esc = s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  return q + esc.split(q).join('\\' + q) + q;
}
const tmpl = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r/g, '\\r');
function splitPh(en) { // -> [text, idx, text, idx, ..., text]
  return en.split(/<x(\d+)\/>/).map((s, i) => (i % 2 ? Number(s) : s));
}

export function transformCode(file, text, tr, opts = {}) {
  if (!HAN.test(text)) return text;
  const sf = parseCode(file, text);
  const keepNode = opts.keepNode || (() => false);
  const meta = (n, kind) => {
    const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line;
    return { file, line: line + 1 + (opts.lineOffset || 0), kind, ctx: (text.split('\n')[line] || '').trim().slice(0, 160) };
  };
  function range(n) { // source text of n with nested units already replaced
    const edits = [];
    collect(n, edits);
    let s = n.getStart(sf), out = '';
    for (const e of edits) { out += text.slice(s, e.a) + e.t; s = e.b; }
    return out + text.slice(s, n.getEnd());
  }
  const operand = (n) => { // safe to place inside a + chain
    const t = range(n);
    return ts.isConditionalExpression(n) || ts.isBinaryExpression(n) || ts.isArrowFunction(n) || ts.isYieldExpression?.(n) ? `(${t})` : t;
  };
  function unit(n) { // -> replacement text or undefined when n is not a unit
    if (keepNode(n)) return null;
    if (ts.isStringLiteralLike(n)) {
      if (!HAN.test(n.text)) return undefined;
      let en = translated(n.text, meta(n, 'string'), tr);
      if (en == null) return null;
      if (n.parent && ts.isBinaryExpression(n.parent) && n.parent.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        // Chinese needs no space next to a number or name; English does
        const root = n.parent.right === n;
        if (root && HAN.test(n.text[0]) && /^[A-Za-z0-9]/.test(en)) en = ' ' + en;
        const follows = n.parent.left === n || (n.parent.parent && ts.isBinaryExpression(n.parent.parent) && n.parent.parent.left === n.parent && n.parent.parent.operatorToken.kind === ts.SyntaxKind.PlusToken);
        if (follows && HAN.test(n.text[n.text.length - 1]) && /[A-Za-z0-9]$/.test(en)) en += ' ';
      }
      if (ts.isNoSubstitutionTemplateLiteral(n)) return '`' + tmpl(en) + '`';
      if (n.parent && ts.isJsxAttribute(n.parent)) return en.includes('"') || en.includes('\\') || en.includes('\n') ? `{${JSON.stringify(en)}}` : `"${en}"`;
      return quote(en, text[n.getStart(sf)]);
    }
    if (ts.isTemplateExpression(n)) {
      const own = n.head.text + n.templateSpans.map((x) => x.literal.text).join('');
      if (!HAN.test(own)) return undefined;
      const src = n.head.text + n.templateSpans.map((x, i) => ph(i) + x.literal.text).join('');
      const en = translated(src, meta(n, 'template'), tr);
      if (en == null) return undefined; // nested units may still translate
      return '`' + splitPh(en).map((p, i) => (i % 2 ? '${' + range(n.templateSpans[p].expression) + '}' : tmpl(p))).join('') + '`';
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const ops = flattenPlus(n);
      const first = ops.findIndex((o) => ts.isStringLiteralLike(o) || ts.isTemplateExpression(o));
      if (first < 0 || ops.filter((o) => ts.isStringLiteralLike(o) && HAN.test(o.text)).length < 2) return undefined;
      if (ops.some((o) => ts.isStringLiteralLike(o) && keepNode(o))) return undefined;
      const exprs = [];
      let src = '';
      const add = (t) => { src += ph(exprs.length); exprs.push(t); };
      let start = 0;
      if (first > 1) { // keep numeric addition before the first string intact
        let l = n; while (flattenPlus(l).length > first) l = l.left;
        add(`(${range(l)})`); start = first;
      }
      for (let i = start; i < ops.length; i++) ts.isStringLiteralLike(ops[i]) ? (src += ops[i].text) : add(operand(ops[i]));
      const en = translated(src, meta(n, 'concat'), tr);
      if (en == null) return undefined;
      const lit = ops.find((o) => ts.isStringLiteral(o));
      const q = lit ? text[lit.getStart(sf)] : "'";
      const parts = splitPh(en).map((p, i) => (i % 2 ? exprs[p] : p === '' ? null : quote(p, q))).filter((p) => p !== null);
      const firstIsText = splitPh(en)[0] !== '';
      const secondIsText = splitPh(en).length > 2 && splitPh(en)[2] !== '';
      if (!firstIsText && !secondIsText) parts.unshift(q + q);
      return parts.join(' + ');
    }
    if (ts.isJsxText(n)) {
      if (!HAN.test(n.text)) return undefined;
      const { lead, body, tail } = core(n.text);
      const en = tr(body, meta(n, 'jsx'));
      if (en == null) return null;
      const sib = n.parent.children || [], i = sib.indexOf(n);
      const glueL = lead === '' && i > 0 && /^[A-Za-z0-9]/.test(en) ? "{' '}" : '';
      const glueR = tail === '' && i < sib.length - 1 && /[A-Za-z0-9:,.]$/.test(en) ? "{' '}" : '';
      return lead + glueL + en.replace(/[{}<>]/g, (c) => `{'${c}'}`) + glueR + tail;
    }
    return undefined;
  }
  function collect(n, edits) {
    const r = unit(n);
    if (r === null) return; // deliberately left alone
    if (r !== undefined) { edits.push({ a: ts.isJsxText(n) ? n.getFullStart() : n.getStart(sf), b: n.getEnd(), t: r }); return; }
    ts.forEachChild(n, (c) => collect(c, edits));
  }
  const edits = [];
  collect(sf, edits);
  let out = '', s = 0;
  for (const e of edits) { out += text.slice(s, e.a) + e.t; s = e.b; }
  return out + text.slice(s);
}

// ---------- HTML ----------
const ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label', 'data-tip', 'data-title', 'data-tooltip', 'data-placeholder', 'content']);
export function transformHtml(file, text, tr, opts = {}) {
  if (!HAN.test(text)) return text;
  const full = /<html[\s>]/i.test(text);
  const doc = full ? parse5.parse(text, { sourceCodeLocationInfo: true }) : parse5.parseFragment(text, { sourceCodeLocationInfo: true });
  const edits = [];
  const lineAt = (o) => text.slice(0, o).split('\n').length;
  (function walk(n) {
    const loc = n.sourceCodeLocation;
    if (n.nodeName === '#text' && loc && n.parentNode?.nodeName !== 'style') {
      const raw = text.slice(loc.startOffset, loc.endOffset);
      if (n.parentNode?.nodeName === 'script') {
        if (HAN.test(raw)) edits.push({ a: loc.startOffset, b: loc.endOffset, t: transformCode(file + '.js', raw, (b, m) => tr(b, { ...m, file }), { ...opts, lineOffset: loc.startLine - 1 }) });
      } else {
        const en = translated(raw, { file, line: loc.startLine, kind: 'html', ctx: raw.trim().slice(0, 160) }, tr);
        if (en != null) edits.push({ a: loc.startOffset, b: loc.endOffset, t: en });
      }
    }
    if (n.attrs && loc?.attrs) for (const a of n.attrs) {
      const l = loc.attrs[a.name];
      if (!l) continue;
      if (a.name === 'lang' && /^zh/i.test(a.value)) edits.push({ a: l.startOffset, b: l.endOffset, t: 'lang="en"' });
      if (!HAN.test(a.value) || !(ATTRS.has(a.name) || (a.name === 'value' && n.nodeName === 'input'))) continue;
      const en = translated(a.value, { file, line: lineAt(l.startOffset), kind: 'html-attr', ctx: a.name }, tr);
      if (en != null) edits.push({ a: l.startOffset, b: l.endOffset, t: `${a.name}="${en.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"` });
    }
    for (const c of n.childNodes || []) walk(c);
    if (n.content) walk(n.content);
  })(doc);
  edits.sort((x, y) => x.a - y.a);
  let out = '', s = 0;
  for (const e of edits) { if (e.a < s) continue; out += text.slice(s, e.a) + e.t; s = e.b; }
  return out + text.slice(s);
}

// ---------- Markdown: one unit per paragraph, fences stay whole ----------
export function transformMd(file, text, tr) {
  const lines = text.split('\n');
  const out = [];
  let buf = [], start = 1, fence = false;
  const flush = () => {
    if (!buf.length) return;
    const s = buf.join('\n');
    out.push(translated(s, { file, line: start, kind: 'md', ctx: '' }, tr) ?? s);
    buf = [];
  };
  lines.forEach((l, i) => {
    const f = /^\s*(```|~~~)/.test(l);
    if (!fence && (l.trim() === '' || buf.length >= 12)) { flush(); if (l.trim() === '') { out.push(l); return; } }
    if (!buf.length) start = i + 1;
    buf.push(l);
    if (f) fence = !fence;
  });
  flush();
  return out.join('\n');
}

export function transformCss(file, text, tr) {
  return text.replace(/(content\s*:\s*)(["'])((?:\\.|(?!\2).)*)\2/g, (m, p, q, s) => {
    if (!HAN.test(s)) return m;
    const en = translated(s, { file, line: 0, kind: 'css', ctx: m }, tr);
    return en == null ? m : p + q + en.split(q).join('\\' + q) + q;
  });
}
export function transformJson(file, text, tr) {
  return text.replace(/"((?:\\.|[^"\\])*)"(\s*:)?/g, (m, _s, colon) => {
    if (colon) return m;
    const v = JSON.parse(m);
    const en = HAN.test(v) ? translated(v, { file, line: 0, kind: 'json', ctx: m.slice(0, 160) }, tr) : null;
    return en == null ? m : JSON.stringify(en);
  });
}

export function transformFile(file, text, tr, opts) {
  if (CODE.test(file)) return transformCode(file, text, tr, opts);
  if (file.endsWith('.html')) return transformHtml(file, text, tr, opts);
  if (file.endsWith('.md')) return transformMd(file, text, tr);
  if (file.endsWith('.css')) return transformCss(file, text, tr);
  if (file.endsWith('.json')) return transformJson(file, text, tr);
  return text;
}

// ---------- Matchers: Chinese text the program COMPARES against ----------
const MATCH_CALLS = /^(includes|startsWith|endsWith|indexOf|lastIndexOf|split|replace|replaceAll|match|matchAll|test|has|querySelector|querySelectorAll|closest|matches)$/;
export const SELECTOR = /\[[\w-]+\s*[*^$~|]?=\s*["'].*["']\s*\]/;
/** Every literal/regex used as a comparison, resolved through variables by the TypeScript checker. */
export function findMatchers(root, files) {
  const abs = files.filter((f) => CODE.test(f)).map((f) => path.join(root, f));
  const prog = ts.createProgram(abs, { allowJs: true, noResolve: false, noEmit: true, target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.Preserve, types: [], skipLibCheck: true });
  const ck = prog.getTypeChecker();
  const found = new Map();
  for (const a of abs) {
    const sf = prog.getSourceFile(a);
    if (!sf || !HAN.test(sf.text)) continue;
    const file = path.relative(root, a).split(path.sep).join('/');
    const add = (n, why) => {
      const nsf = n.getSourceFile(), nf = path.relative(root, nsf.fileName).split(path.sep).join('/');
      const key = nf + ':' + n.getStart(nsf);
      if (!found.has(key)) found.set(key, { file: nf, pos: n.getStart(nsf), line: nsf.getLineAndCharacterOfPosition(n.getStart(nsf)).line + 1, why, text: n.getText(nsf), value: ts.isRegularExpressionLiteral(n) ? null : n.text });
    };
    const lits = (n, why) => { // literals reachable inside an initializer
      if (!n) return;
      if (ts.isRegularExpressionLiteral(n) || ts.isStringLiteralLike(n)) { if (HAN.test(n.text)) add(n, why); return; }
      if (ts.isArrayLiteralExpression(n)) { n.elements.forEach((e) => lits(e, why)); return; }
      if (ts.isNewExpression(n)) { (n.arguments || []).forEach((e) => lits(e, why)); return; }
      if (ts.isAsExpression(n) || ts.isParenthesizedExpression(n)) { lits(n.expression, why); return; }
      if (ts.isConditionalExpression(n)) { lits(n.whenTrue, why); lits(n.whenFalse, why); }
    };
    const resolve = (n, why, depth = 0) => {
      if (!n || depth > 4) return;
      lits(n, why);
      let id = n;
      if (ts.isPropertyAccessExpression(n)) id = n.name;
      if (!ts.isIdentifier(id)) return;
      let sym = ck.getSymbolAtLocation(id);
      if (sym && sym.flags & ts.SymbolFlags.Alias) sym = ck.getAliasedSymbol(sym);
      for (const d of sym?.declarations || []) {
        if (ts.isVariableDeclaration(d) && d.initializer) {
          if (ts.isForOfStatement(d.parent.parent)) resolve(d.parent.parent.expression, why, depth + 1); else lits(d.initializer, why);
        } else if (ts.isVariableDeclaration(d) && d.parent?.parent && ts.isForOfStatement(d.parent.parent)) resolve(d.parent.parent.expression, why, depth + 1);
        else if (ts.isPropertyAssignment(d)) lits(d.initializer, why);
        else if (ts.isParameter(d) && (ts.isArrowFunction(d.parent) || ts.isFunctionExpression(d.parent)) && ts.isCallExpression(d.parent.parent)) {
          const c = d.parent.parent.expression;
          if (ts.isPropertyAccessExpression(c) && /^(some|every|find|findIndex|filter|forEach)$/.test(c.name.text)) resolve(c.expression, why, depth + 1);
        }
      }
    };
    (function v(n) {
      if (ts.isRegularExpressionLiteral(n) && HAN.test(n.text)) add(n, 'regex');
      else if (ts.isStringLiteralLike(n) && HAN.test(n.text) && SELECTOR.test(n.text)) add(n, 'selector');
      else if (ts.isCallExpression(n)) {
        const c = n.expression, nm = ts.isPropertyAccessExpression(c) ? c.name.text : '';
        if (MATCH_CALLS.test(nm)) {
          if (n.arguments[0]) resolve(n.arguments[0], nm);
          if (nm === 'test' || nm === 'has') resolve(c.expression, nm);
        }
      } else if (ts.isBinaryExpression(n) && /^[!=]==?$/.test(n.operatorToken.getText(sf))) { resolve(n.left, '==='); resolve(n.right, '==='); }
      else if (ts.isCaseClause(n)) resolve(n.expression, 'case');
      else if (ts.isNewExpression(n) && n.expression.getText(sf) === 'RegExp') resolve(n.arguments?.[0], 'RegExp');
      ts.forEachChild(n, v);
    })(sf);
  }
  return [...found.values()];
}

// ---------- Proof that only text changed ----------
/** Code shape with every string erased. Two files with equal shapes differ only in their texts. */
export function shape(file, text) {
  const sf = parseCode(file, text);
  const S = (n) => {
    if (ts.isParenthesizedExpression(n) && (ts.isBinaryExpression(n.expression) || ts.isConditionalExpression(n.expression))) return S(n.expression);
    if (ts.isStringLiteralLike(n)) return 'T';
    if (ts.isTemplateExpression(n)) return 'T(' + n.templateSpans.map((x) => S(x.expression)).sort().join(',') + ')';
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const ops = flattenPlus(n);
      const first = ops.findIndex(isText);
      if (first >= 0) {
        const ex = [];
        let start = 0;
        if (first > 1) { let l = n; while (flattenPlus(l).length > first) l = l.left; ex.push(S(l)); start = first; }
        for (let i = start; i < ops.length; i++) if (!ts.isStringLiteralLike(ops[i])) ex.push(S(ops[i]));
        // chains and their rebuilt form compare equal as long as the same expressions are shown
        return ex.length ? 'T(' + ex.sort().join(',') + ')' : 'T';
      }
    }
    if (ts.isJsxText(n)) return '';
    if (ts.isJsxExpression(n) && n.expression && ts.isStringLiteralLike(n.expression) && n.parent && !ts.isJsxAttribute(n.parent)) return '';
    if (ts.isJsxAttribute(n) && n.initializer) {
      const i = n.initializer;
      if (ts.isStringLiteral(i) || (ts.isJsxExpression(i) && i.expression && ts.isStringLiteral(i.expression))) return `A:${n.name.getText(sf)}=T`;
    }
    const kids = [];
    n.forEachChild((c) => { const s = S(c); if (s) kids.push(s); });
    if (!kids.length) return ts.SyntaxKind[n.kind] + (ts.isIdentifier(n) || ts.isNumericLiteral(n) || ts.isRegularExpressionLiteral(n) ? ':' + n.text : '');
    let op = '';
    if (ts.isBinaryExpression(n)) op = n.operatorToken.getText(sf);
    else if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) op = String(n.operator);
    return ts.SyntaxKind[n.kind] + op + '[' + kids.join(' ') + ']';
  };
  return S(sf);
}
export function syntaxErrors(file, text) {
  return parseCode(file, text).parseDiagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' '));
}
/** Chinese text still visible after translation (comments and regexes excluded). */
export function leftovers(file, text) {
  const out = [];
  transformFile(file, text, (body, m) => { out.push({ ...m, text: body }); return body; }, {});
  return out;
}

// ---------- Validation of one translation ----------
const bag = (s, re) => (s.match(re) || []).sort().join('\u0001');
export function validate(zh, en, keepTerms = []) {
  const e = [];
  if (typeof en !== 'string' || !en.trim()) return ['empty'];
  let bare = en;
  for (const k of keepTerms) bare = bare.split(k).join('');
  if (CJK.test(bare)) e.push('still contains Chinese characters or Chinese punctuation: ' + (bare.match(new RegExp(CJK.source, 'g')) || []).slice(0, 8).join(''));
  if (bag(zh, /<x\d+\/>/g) !== bag(en, /<x\d+\/>/g)) e.push(`must contain exactly these tags: ${zh.match(/<x\d+\/>/g)?.join(' ') || 'none'}`);
  const rest = (s) => s.replace(/<x\d+\/>/g, '');
  if (bag(zh, /\{\{?\w+\}?\}/g) !== bag(en, /\{\{?\w+\}?\}/g)) e.push(`must contain exactly these placeholders: ${zh.match(/\{\{?\w+\}?\}/g)?.join(' ') || 'none'}`);
  const tags = (x) => (rest(x).match(/<\/?[a-zA-Z][\w-]*(?:"[^"]*"|'[^']*'|[^<>"'])*>/g) || []).map((t) => t.replace(/\b(title|placeholder|aria-label|alt|label|data-tip|data-title|data-tooltip|data-placeholder)=("[^"]*"|'[^']*')/g, '$1')).filter((t) => !HAN.test(t)).sort().join('\u0001');
  if (tags(zh) !== tags(en) && !HAN.test(zh.match(/<[\u3400-\u9fff]/)?.[0] || '')) e.push('HTML tags must stay identical');
  for (const u of new Set(zh.match(/https?:\/\/[\w./?=&%#:@~+-]+/g) || [])) if (!en.includes(u)) e.push('missing URL ' + u);
  for (const t of new Set(rest(zh).match(/`[^`\n]+`/g) || [])) if (!HAN.test(t) && !en.includes(t)) e.push('missing code span ' + t);
  for (const t of new Set(rest(zh).match(/(?<![\w-])--?[a-z][\w-]+|[A-Za-z_$][\w$]*(?:[._/-][\w$]+)+|[a-z]+[A-Z][\w]*|[A-Z][A-Z0-9]*_[A-Z0-9_]+/g) || [])) if (!en.includes(t)) e.push('missing identifier ' + t);
  if ((zh.match(/^\s*(```|~~~)/gm) || []).length !== (en.match(/^\s*(```|~~~)/gm) || []).length) e.push('code fences changed');
  if (zh.split('\n').length !== en.split('\n').length) e.push(`must have exactly ${zh.split('\n').length} lines`);
  if (/用中文|中文(回复|回答|输出)|简体中文/.test(zh) && /\bChinese\b/.test(en)) e.push('the English app must ask the AI for English: write "English" where the source says Chinese');
  if (en.length > zh.length * 9 + 60) e.push('far too long');
  if (en !== en.trim()) e.push('no leading or trailing spaces');
  return e;
}
