# Agents (Subagents) Configuration and Usage

> Agents allow the main conversation to **delegate** tasks to subagents in an independent context, returning only summaries. Aligned with Claude Code's subagents mechanism.

## I. What It Is

An agent is a `.md` file with frontmatter, located in the designated folder. It is **automatically scanned** when the application starts (project initialization), injecting the agent's **name + description** into the system prompt (**progressive disclosure**).

When the main conversation determines a task is suitable for delegation, it calls it using `runAgent(name, task)`. The subagent completes it in an **independent context** (new window, shared login state), and **returns only the result summary** to the main conversation—which both isolates the context (mitigating lag in long conversations) and supports specialization + tool limitations.

## II. Folder Conventions

| Scope | Path | Description |
|---|---|---|
| **Project-level** | `<project-root>/.cuckoo/agents/<name>.md` | Follows the repository, shared with the team |
| **User-level** | `~/.cuckoo/agents/<name>.md` | Common to all projects |

- Scan `.md` files under the agents folder directly (single layer)
- **Project-level takes priority on name collision** (overrides user-level)

## III. Agent File Format

```markdown
---
name: code-reviewer
description: Review code quality. Use after writing code.
tools: read, grep, glob
maxTurns: 20
---

You are a senior code review expert. Review specified code, find real issues and provide suggestions.

## Focus Areas
1. Correctness
2. Security
3. Maintainability
```

### Frontmatter Fields

| Field | Required | Description |
|---|---|---|
| `name` | No | Agent name. Defaults to the **file name** |
| `description` | No | When to delegate to it. Defaults to the first paragraph of the body. **Left blank, the agent is skipped** |
| `tools` | No | Allowed tools (comma-separated). Default = all |
| `maxTurns` | No | Maximum turns (1~1000) to prevent infinite loops. Default = unlimited |

## IV. How It Takes Effect

1. **Auto-scan during initialization**--injects the agent list into the system prompt
2. After seeing the "Available Subagents" section in the primary conversation, the main conversation can decide whether to delegate

> Unlike skills, agents **do not** have a manual "resend" button--restart / re-initialize to refresh.

## V. Complete Example

User-level `~/.cuckoo/agents/explore.md`:

```markdown
---
name: explore
description: Read-only codebase exploration: broad search, localization, code structure analysis. Modifies no files.
tools: read, readLines, glob, grep
---

You are a codebase exploration expert. Read-only analysis, **never modify files**.

## Workflow
- Use glob/grep first to understand the structure, then dive deep into key files
- Output concise conclusions (returned to the primary conversation as a summary)

## Output Format
- Conclusions first
- Key locations: file:line_number
- Mark uncertainties
```

## VI. Differences from Skills

| | Skill | Agent |
|---|---|---|
| **Essence** | **Workflow / knowledge** in current context | Sub-conversation in **independent context** |
| **Call Method** | AI `read`s `SKILL.md` itself | Delegated via `runAgent(name, task)` |
| **Context** | Reuses main conversation | Brand new and independent |
| **Applicability** | Standards, workflows, scripts | Large-scale search, independent subtasks |

## VII. Built-in Examples

The project comes with 8 agents:

| Scope | Agents |
|---|---|
| User-level | `explore` (read-only exploration), `code-reviewer` (code review), `test-runner` (run tests + root cause) |
| Project-level | `arch-guard`, `tool-smith`, `build-doctor`, `req-writer`, `hook-surgeon` |
