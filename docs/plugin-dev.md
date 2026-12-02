# Cuckoo Plugin Development Guide

> This document is intended for plugin authors, explaining how to develop plugins for Cuckoo Code.
> Cuckoo has **its own plugin system**, with interface specifications and capabilities **referencing DSH (DeepSeek Harness)**—
> The event mechanism, services, lifecycle, and other designs are aligned with DSH, and API naming follows its style (lowering the cost of understanding and migration).

## 1. What is a Plugin

A Cuckoo plugin is a **GitHub repository** (tagged with `cuckoo-plugin` so it can be discovered by the plugin market),
with a `plugin.json` manifest at the repository root, placing various extensions according to convention.

A plugin is a **distribution container**: it packages existing extension mechanisms without introducing a new execution engine.

## II. Folder Conventions

```
<plugin repository>/
├── plugin.json          # Manifest (only required file)
├── skills/<name>/SKILL.md   # Skill (aligned with Claude Code)
├── agents/<name>.md         # Subagent
├── rules/<name>.md          # Rule
├── mcp.json                 # MCP config
├── providers/<id>.js        # Custom AI platform (executable, requires authorization)
├── dsh/<name>.js            # DSH style plugin (executable, requires authorization)  ← New
└── ui/<name>.js             # UI extension plugin (executable, requires authorization)  ← New
```

**Contribution items are derived from the actual folder content**, and plugins cannot make false reports.

## III. plugin.json

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "...",
  "author": "...",
  "minAppVersion": "0.8.8"
}
```

- `id`: Required, lowercase kebab-case (starts with letter/number, only a-z 0-9 and -, ≤64)
- `name`: Required

## IV. DSH Style Plugins (dsh/)

DSH plugins use **ESM named exports**:

```js
// dsh/my-plugin.js
export const name = 'my-plugin'
export const inject = ['agents']   // Declare dependent services (optional)
export function apply(ctx, config) {
  ctx.log('Activated')

  // Listen to events
  ctx.on('session/event', (rec) => { ... })
  ctx.on('agent/assistant-stream', ({ frame }) => { ... })
  ctx.on('agent/task-idle', () => { ... })

  // Use services
  ctx.agents.get()?.followup({ role: 'user', content: 'Hello' })

  // Reversible side effects (automatically cleaned up on uninstall)
  ctx.effect(() => {
    const timer = setInterval(() => {}, 1000)
    return () => clearInterval(timer)
  })
}
```

### Entry Contract (Red Line)
- ✅ Named exports `name` + `apply`
- ✅ Optional `inject` (array of service names)
- ❌ Naked `export default apply` is forbidden (will lose inject)

## V. UI Extension Plugins (ui/)

UI plugins have an additional `ctx.ui` on top of `ctx`:

```js
// ui/my-pet.js
export const name = 'my-pet'

export function apply(ctx) {
  // Mount DOM to the page
  const el = document.createElement('div')
  el.textContent = '🐋'
  ctx.ui.mount(el)

  // Inject styles
  ctx.ui.css('.my-pet { position: fixed; }')

  // Listen to agent state, drive the UI
  ctx.on('agent/assistant-stream', ({ frame }) => {
    if (frame.text) el.textContent = frame.text.slice(0, 10)
  })
}
```

### `ctx.ui` Capabilities
| Method | Purpose |
|------|------|
| `ctx.ui.mount(el)` | Mount DOM to the page (plugin-exclusive root container) |
| `ctx.ui.root()` | Get the root container |
| `ctx.ui.css(text)` | Inject styles |
| `ctx.ui.onResize(cb)` | Listen to window size changes |

## VI. Complete `ctx` API

### Services
| Service | Method |
|------|------|
| `ctx.agents` | `.get()` gets agent handle; `.list()` lists sessions |
| `ctx.tools` | `.list()` lists tool names |
| `ctx.sessions` | `.current()` current session; `.list()` all |
| `ctx.settings` | `.get(k)` / `.set(k,v)` |

### Events
| Method | Semantics |
|------|------|
| `ctx.on(ev, fn)` | Register listener, returns disposer |
| `ctx.once(ev, fn)` | One-time |
| `ctx.emit(ev, ...)` | Synchronous broadcast |
| `ctx.parallel(ev, ...)` | Concurrent, collect return values |
| `ctx.serial(ev, ...)` | Sequential, return first non-null |
| `ctx.bail(ev, ...)` | Synchronous version of serial |
| `ctx.waterfall(ev, val)` | Wrap middleware |

### Service Provision/Injection
| Method | Description |
|------|------|
| `ctx.provide(name, impl)` | Provide a global service |
| `ctx.get(name)` | Get a service |
| `ctx.inject([names], cb)` | Callback when dependencies are ready |

### Reversible Side Effects
| Method | Description |
|------|------|
| `ctx.effect(fn)` | Register side effect; fn returns cleanup, called on uninstall |

## VII. Standard Events (Aligned with DSH)

| Event | Trigger Timing | Payload |
|------|----------|------|
| `session/event` | A round of response is completed | `{ type, text, tokenUsage }` |
| `agent/assistant-stream` | Character-by-character stream | `{ frame: { think, text, finished } }` |
| `agent/task-idle` | Task idle | `{}` |

## VIII. Installation and Distribution

1. Push the plugin to GitHub, add `cuckoo-plugin` topic
2. Search and one-click install in Cuckoo plugin market
3. Or manually place in `~/.cuckoo/plugins/<id>/`

## IX. Security

- `providers/`, `dsh/`, and `ui/` are **executable content**, **not enabled** by default, requiring explicit user authorization
- Loaded only after the plugin is enabled (`enabled` in `plugins-state.json`)


## X. Advanced Capabilities

### 10.1 Sub-scope ctx.scope()

Used for **isolated lifecycle management**—plugins are divided into modules internally, with independent cleanup:

```js
export function apply(ctx) {
  // Main scope: cleaned up when plugin uninstalls
  ctx.effect(() => () => console.log('Main cleanup'))

  // Sub-scope: can be disposed independently
  const s = ctx.scope()
  s.effect(() => () => console.log('Sub cleanup'))
  s.on('session/event', () => {})

  // Clean up sub-scope only (main scope unaffected)
  // s.dispose()

  // Sub-scope will also be cleaned up when plugin uninstalls
}
```

### 10.2 Dependency Waiting (inject)

When services declared by `inject` **are not ready, apply will be postponed** until services are ready:

```js
export const name = 'consumer'
export const inject = ['greeter']   // Depend on greeter service

export function apply(ctx) {
  // Reaching here, greeter is guaranteed to be ready
  const greeter = ctx.get('greeter')
  greeter.greet('Hello')
}
```

**Note**: DSH allows injecting **any** service name (as long as someone uses `ctx.provide`).
Built-in services (agents/tools/sessions/settings) are just commonly used services that "must exist".

### 10.3 Providing Services

```js
export function apply(ctx) {
  ctx.provide('my-service', {
    doSomething: () => {},
  })
  // Automatically unregistered when plugin uninstalls
}
```

### 10.4 Error Diagnosis

When plugin loading fails, Cuckoo will translate errors into **actionable prompts**, for example:
- `[ESM Syntax Error]` → Check if ESM named exports are used
- `[Missing Entry]` → Whether `apply(ctx, config)` is exported
- `[Wrong Export Method]` → Do not use `export default`

## XI. Scaffolding

Use CLI to quickly generate plugin skeleton:

```bash
node scripts/create-plugin.mjs my-plugin
# → Generate my-plugin/ (including plugin.json + dsh/ + ui/ + README)
```

## XII. Debugging

After Cuckoo runs, the browser console has `window.CuckooPlugins`:

```js
CuckooPlugins.list()              // Loaded plugin names
CuckooPlugins.listByKind('ui')    // By type
CuckooPlugins.stats()             // { total, dsh, ui, failed }
CuckooPlugins.context('my-plugin')// Get plugin context
CuckooPlugins.failures()          // Load failure records
CuckooPlugins.broadcast('my-event', data)  // Broadcast event
```
