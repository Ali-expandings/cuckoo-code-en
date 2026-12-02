# Cuckoo Code Roadmap

> This file records the work plan for the next stage, sorted by priority.

---

## Completed (to date)

- [x] Basic framework: Electron window + overlay injection
- [x] Tool call system: read/write/edit/glob/grep/bash, etc.
- [x] Project initialization: folder selection + folder tree + systemPrompt injection
- [x] Multi-window management: independent profile context per window
- [x] MCP support: config management + SDK connection + UI panel + mcpCall tool
- [x] Custom Provider: import/replace/delete, supporting platforms like DeepSeek/Claude
- [x] Plugin market: GitHub `topic:cuckoo-plugin` auto-discovery + one-click install/uninstall (plugin = distribution container, reusing existing five extension mechanisms)

---

## Next stage plan (by priority)

### 1. Platform support

**Goal**: Gradually integrate more AI platforms, first bringing ChatGPT to the same full capabilities as DeepSeek.

- [ ] ChatGPT (full support for all existing capabilities, domain: chatgpt.com)
- [ ] Grok
- [ ] Gemini

**Acceptance criteria**: All three platforms can converse normally within the app, and existing capabilities such as project initialization, tool calls, command interception, session list, and MCP are all fully usable.

---

### 2. Optimization

**Goal**: Improve the core user experience and reduce interruptions and lag.

- [ ] Stop thinking midway
- [ ] Retry on network exception
- [ ] Prompt for manual parsing when tool call exceptions occur

**Acceptance criteria**: Users can actively interrupt AI thinking; automatic recovery after network jitter; clear manual parsing prompts when tool calls fail.

---

### 3. New features

**Goal**: Enhance Agent extensibility.

- [ ] Skill support

**Acceptance criteria**: Custom skills can be loaded and executed.

---

### 4. Lower-priority features (parallel, in no particular order)

**Goal**: Further improve long conversation and complex task capabilities.

- [ ] Support sub-agents
- [ ] Session compact

**Acceptance criteria**: Determined after evaluating results based on actual usage.

---

## Notes

- Proceed in order of priority: platform support → optimization → Skill → sub-agent / session compact
- Check off the corresponding item upon completion
- If priority adjustments are needed, modify this file directly
