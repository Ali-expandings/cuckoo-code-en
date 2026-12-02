# My Plugin

## Installation

Push to GitHub, add the `cuckoo-plugin` topic, and install it in the Cuckoo plugin market.

Or manually place it in `~/.cuckoo/plugins/my-plugin/`.

## Structure

```
my-plugin/
├── plugin.json      # Manifest
├── dsh/main.js      # DSH style plugin (optional)
├── ui/widget.js     # UI extension (optional)
├── skills/          # Skills (optional)
├── agents/          # Subagents (optional)
├── rules/           # Rules (optional)
├── mcp.json         # MCP config (optional)
└── providers/       # Custom platforms (optional)
```

See Cuckoo repository `docs/plugin-dev.md` for details.
