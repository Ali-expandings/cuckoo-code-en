// node --test test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import * as L from './lib.mjs'; import { mask, translateAll } from './translate.mjs';
const dict = (d) => (b) => d[b] ?? null;
const T = (src, d, f = 'a.ts') => { const o = L.transformCode(f, src, dict(d)); assert.deepEqual(L.syntaxErrors(f, o), []); assert.equal(L.shape(f, src), L.shape(f, o)); return o; };
test('concat can be reordered', () => assert.equal(T("x('已重试 ' + n + ' 次：' + e)", { '已重试 <x0/> 次：<x1/>': 'After <x0/> retries: <x1/>' }), "x('After ' + n + ' retries: ' + e)"));
test('concat starting with two values stays a string', () => assert.equal(T("x('共' + a + '个' + b)", { '共<x0/>个<x1/>': '<x1/><x0/> total' }), "x('' + b + a + ' total')"));
test('numeric addition before text is kept', () => assert.equal(T("x(a + b + '个，共' + c + '个')", { '<x0/>个，共<x1/>个': '<x0/> of <x1/>' }), "x((a + b) + ' of ' + c)"));
test('space added after a number', () => assert.equal(T("n + '个'", { 个: 'items' }), "n + ' items'"));
test('nested ternary inside chain', () => assert.equal(T("x('前' + (a ? '开' : '关') + '后')", { '前<x0/>后': 'pre <x0/> post', 开: 'on', 关: 'off' }), "x('pre ' + (a ? 'on' : 'off') + ' post')"));
test('template literal', () => assert.equal(T('`共 ${n} 条 \\` \\${x}`', { '共 <x0/> 条 ` ${x}': '<x0/> items ` ${x}' }), '`${n} items \\` \\${x}`'));
test('quotes and newlines escaped', () => assert.equal(T("a('不\\n行')", { '不\n行': "can't\ndo" }), "a('can\\'t\\ndo')"));
test('jsx', () => assert.equal(T('const a = <p>共{n}条</p>', { 共: 'Total', 条: 'items' }, 'a.tsx'), "const a = <p>Total{' '}{n}{' '}items</p>"));
test('jsx attribute with quotes', () => assert.equal(T('const a = <p title="删除" />', { 删除: 'Delete "x"' }, 'a.tsx'), 'const a = <p title={"Delete \\"x\\""} />'));
test('comments and regexes untouched', () => { const s = "// 注释\nconst r = /停止/; /* 说明 */"; assert.equal(T(s, { 注释: 'no', 停止: 'no' }), s); });
test('html text, attributes, script, lang', () => assert.equal(L.transformHtml('a.html', '<html lang="zh-CN"><body><p title="标题">文本</p><script>a("文本")</script></body></html>', dict({ 标题: 'Title', 文本: 'Text' })), '<html lang="en"><body><p title="Title">Text</p><script>a("Text")</script></body></html>'));
test('shape notices code changes', () => { assert.notEqual(L.shape('a.ts', 'f(a)'), L.shape('a.ts', 'f(b)')); assert.notEqual(L.shape('a.ts', 'a < b'), L.shape('a.ts', 'a > b')); assert.notEqual(L.shape('a.ts', "x('a' + n)"), L.shape('a.ts', "x('a')")); assert.notEqual(L.shape('a.ts', '/a/.test(b)'), L.shape('a.ts', '/b/.test(b)')); });
const bad = [['共 <x0/> 条', 'items'], ['共 <x0/> 条', '<x0/><x0/> items'], ['共 {n} 条', '{m} items'], ['取消', '取消'], ['取消', 'Cancel。'], ['取消', ''], ['取消', ' Cancel'], ['用 `readFile` 读', 'read it'], ['看 offset= 和 readHeader', 'see offset='], ['一\n二', 'one two'], ['<b title="重命名">名</b>', '<i title="Rename">n</i>'], ['用中文总结', 'Summarize in Chinese'], ['见 https://a.b/c', 'see it'], ['取消', '<script>x</script>'], ['好', 'x'.repeat(200)]];
for (const [zh, en] of bad) test('rejects ' + JSON.stringify(en.slice(0, 30)), () => assert.ok(L.validate(zh, en).length));
for (const [zh, en] of [['取消', 'Cancel'], ['<b title="重命名">名</b>', '<b title="Rename">n</b>'], ['用中文总结', 'Summarize in English'], ['共 <x0/> 条', '<x0/> items']]) test('accepts ' + en, () => assert.deepEqual(L.validate(zh, en), []));
test('mask round trip', () => { const s = '<div class="long-class-name">中</div>'; const m = mask(s); assert.ok(!m.out.includes('class')); assert.equal(m.restore(m.out), s); });
test('bad answers are retried, then reported', async () => {
  let n = 0; const memory = {};
  const r = await translateAll({ pending: [{ zh: '取消', meta: { kind: 'string', file: 'f' } }, { zh: '共 <x0/> 条', meta: { kind: 'string', file: 'f' } }], memory, save() {}, cfg: { batchSize: 40, batchChars: 999, keepTerms: [] }, prompt: '', glossary: {}, log() {}, ask: async (_m, _s, it) => { n++; return it.map((i) => ({ id: i.id, en: i.zh === '取消' ? (n > 2 ? 'Cancel' : '取消') : 'items' })); } });
  assert.equal(memory['取消'], 'Cancel'); assert.equal(r.failed.length, 1); assert.ok(r.failed[0].why[0].includes('<x0/>'));
});

// Gemini API behaviour, with a fake network
const cfg = { models: ['a', 'b'], batchSize: 40, batchChars: 999, keepTerms: [], secondsBetweenCalls: 0, callTimeoutSec: 1 };
const net = (fn) => { globalThis.fetch = async (url, o) => { if (/models\?/.test(url)) return new Response(JSON.stringify({ models: ['a', 'b'].map((m) => ({ name: 'models/' + m, supportedGenerationMethods: ['generateContent'] })) })); const m = /models\/(\w+):/.exec(url)[1]; const items = JSON.parse(JSON.parse(o.body).contents[0].parts[0].text).items; return fn(m, items, o); }; };
const good = (items) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: items.map((i) => ({ id: i.id, en: 'Cancel' })) }) }] } }] }));
const go = (memory = {}) => translateAll({ pending: [{ zh: '删除', meta: { kind: 'string', file: 'f' } }], memory, save() {}, cfg, prompt: '', glossary: {}, key: 'k', log() {}, wait: async () => {} });
test('a hanging model is dropped, the next one is used', async () => { const m = {}; net((x, it) => { if (x === 'a') throw new DOMException('t', 'TimeoutError'); return good(it); }); const r = await go(m); assert.equal(m['删除'], 'Cancel'); assert.equal(r.paused, false); });
test('a model that hangs later is dropped too', async () => { const m = {}; let n = 0; net((x, it) => { if (x === 'a' && ++n > 1) throw new DOMException('t', 'TimeoutError'); return good(it); }); await go(m); assert.equal(m['删除'], 'Cancel'); });
test('all models hanging fails loudly', async () => { net(() => { throw new DOMException('t', 'TimeoutError'); }); await assert.rejects(go(), /No Gemini model answered/); });
test('daily quota pauses', async () => { net(() => new Response('{"quotaId": "GenerateRequestsPerDay"}', { status: 429 })); assert.equal((await go()).paused, true); });
test('short 429 waits and continues', async () => { const m = {}; let n = 0; net((x, it) => (++n === 2 ? new Response('{"quotaId": "PerMinute","retryDelay": "1s"}', { status: 429 }) : good(it))); await go(m); assert.equal(m['删除'], 'Cancel'); });
test('a bad key fails loudly', async () => { net(() => new Response('denied', { status: 403 })); await assert.rejects(go(), /403/); });

test('code inside a string is never sent to the model', () => {
  const sent = []; const src = "run('(async () => {\\n  // 注释\\n  throw new Error(\\'工具失败\\');\\n})()')";
  const o = L.transformCode('a.ts', src, (b) => { sent.push(b); return 'Tool failed'; });
  assert.deepEqual(sent, ['工具失败']); assert.ok(o.includes('Tool failed') && o.includes('async () =>') && o.includes('注释'));
});
test('code built by concatenation keeps its values', () => {
  const sent = []; const o = L.transformCode('a.ts', "x('(() => {\\n const a = ' + v + ';\\n log(\\'第一\\');' + '\\n log(\\'第二\\');\\n})()')", (b) => { sent.push(b); return b === '第一' ? 'one' : 'two'; });
  assert.deepEqual(sent, ['第一', '第二']); assert.ok(/\+ v \+/.test(o) && o.includes('one') && o.includes('two'));
});
test('prose that mentions code is still text', () => { for (const t of ['插件必须用命名导出：export function apply。', 'window.api 不存在', '取消;', '用 log() 输出过程；最后可用 return 返回']) assert.equal(L.isCode(t, 'string'), false, t); });
