# MCP Configuration and Usage

> MCP (Model Context Protocol) lets AI call **external tools**--file systems, databases, browsers, third-party services, etc.
> Cuckoo Code uses a **Claude Desktop compatible format**, configurations can be easily shared / imported.

## I. What It Is

MCP is an open protocol: **MCP servers** expose a set of tools, and the **MCP client** (Cuckoo Code) connects to them and hands the tools over for the AI to call.

Example: Install a filesystem server and the AI can read files in your specified folder; install a mysql server and the AI can query the database.

After connecting, the AI uses MCP through three tools:

| Tool | Purpose |
|---|---|
| `mcpListServers()` | List all configured servers (including enable/connection status) |
| `mcpGetTools(server)` | View tools and parameters provided by a server |
| `mcpCall(server, tool, args)` | Call a specific tool |

> The AI will **check list -> view tools -> call** (guided in the prompt).

## II. Configuration File Locations

| Scope | Configuration Path | Description |
|---|---|---|
| **Project-level** | `<project-root>/.cuckoo/mcp.json` | Travels with the repository, shared with the team |
| **User-level** | `~/.cuckoo/mcp.json` | Common to all projects |
| **Plugin-level** | Plugin folder `mcp.json` | Installed with the plugin (requires authorization), name prefixed with `<plugin-id>:` |

- **Priority on name collision: Project-level > User-level > Plugin-level**
- Enable state is **stored separately** (does not pollute the main config): `mcp-state.json` (in the same folder)
- First startup will **automatically migrate** old `userData/mcp.json` to `~/.cuckoo/mcp.json` (old file is kept)

## III. Configuration Format

Claude Desktop compatible:

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:/my-project"]
    },
    "remote-db": {
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer xxx" }
    }
  }
}
```

### Two Types

| Type | Identification | Fields |
|---|---|---|
| **stdio** | Has `command` | `command` (required), `args`, `env`, `cwd` |
| **http** | Has `url` | `url` (required), `headers` |

### Field Description

| Field | Type | Description |
|---|---|---|
| `command` | string | stdio: startup command (e.g., `npx`, `node`, `python`) |
| `args` | string[] | stdio: command arguments |
| `env` | object | stdio: extra environment variables |
| `cwd` | string | stdio: working directory |
| `url` | string | http: server address |
| `headers` | object | http: request headers (e.g., for auth) |

## IV. Common Examples

### File System (stdio)

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:/my-project"]
    }
  }
}
```

### Remote HTTP Server

```json
{
  "mcpServers": {
    "my-service": {
      "url": "https://mcp.example.com/sse",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

### With Environment Variables (e.g., Database Connection)

```json
{
  "mcpServers": {
    "mysql": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-mysql"],
      "env": { "MYSQL_URL": "mysql://user:pass@localhost:3306/db" }
    }
  }
}
```

## V. Enable / Disable

The enabled state is stored in the sibling `mcp-state.json`:

```json
{ "filesystem": false }
```

- **Enabled by default** (unrecorded = enabled)
- Set to `false` to disable (no connection, not exposed to AI)
- Visual switch in the sidebar "MCP" page

## VI. Managing in the UI

Sidebar "**MCP**" page:

- Lists all servers (name / type / source / connection status)
- **Enable / Disable** switch
- **Edit JSON** (user-level configuration)
- View tool list

## VII. Security Notice

- **stdio spawns child processes**--equivalent to running third-party code on your machine, please **only install trusted servers**
- **http headers** may contain secrets, be careful not to commit them to the repository (if project-level `mcp.json` contains secrets, it is recommended to put them at the user level or add them to `.gitignore`)
- **Plugin-sourced MCPs** require **explicit authorization** before loading (executable content is not saved to disk by default)

## VIII. Troubleshooting

| Symptom | Troubleshooting |
|---|---|
| Server cannot connect | Check if `command` is in PATH and `args` are correct; stdio may need to download (npx) on first run |
| Tool list is empty | Call `mcpGetTools(server)` to see if there is an error; the server may have failed to initialize |
| Name conflict | Project level overrides user level; check if both have the same name |
| Configuration changes not taking effect | Reinitialize the project / restart the window |
