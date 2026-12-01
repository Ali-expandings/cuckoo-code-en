// Starts the packaged app and checks that its window opens and its text is English.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const exe = process.argv[2], port = 9333, dir = 'cuckoo-smoke-' + process.pid;
const p = spawn(exe, ['--remote-debugging-port=' + port, '--no-sandbox'], { env: { ...process.env, CUCKOO_SESSION_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d));
let dead = null; p.on('exit', (c) => (dead = c)); p.on('error', (e) => { dead = e.message; });
const end = (code, msg) => { console.log(msg); if (code) console.log(log.slice(-3000)); p.kill('SIGKILL'); if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F']); setTimeout(() => process.exit(code), 1500); };
const sleep = (n) => new Promise((r) => setTimeout(r, n));
let pages = [];
for (let i = 0; i < 45 && dead === null; i++) {
  await sleep(1000);
  try { pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.url.startsWith('file:')); if (pages.length && i > 8) break; } catch { /* starting */ }
}
if (dead !== null) end(1, '::error::app exited at start: ' + dead);
else if (!pages.length) end(1, '::error::no window opened');
else {
  let han = [], seen = 0;
  for (const t of pages) {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const v = await new Promise((r) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result?.result?.value || ''); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, expression: "document.body.innerText+'\\n'+[...document.querySelectorAll('[title],[placeholder],[aria-label]')].map(e=>(e.title||'')+' '+(e.placeholder||'')+' '+(e.getAttribute('aria-label')||'')).join('\\n')" } })); });
    ws.close(); seen += v.length;
    han.push(...v.split('\n').filter((l) => /[㐀-鿿]/.test(l)).map((l) => path.basename(t.url) + ': ' + l.trim().slice(0, 100)));
    if (process.env.SMOKE_DUMP) console.log('--', path.basename(t.url), '\n' + v.slice(0, 600));
  }
  if (!seen) end(1, '::error::windows are empty');
  else if (han.length) end(1, '::error::Chinese text on screen:\n' + han.slice(0, 20).join('\n'));
  else end(0, `Smoke test passed: ${pages.length} pages, ${seen} characters, no Chinese`);
}
