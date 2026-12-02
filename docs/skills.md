# Skills Configuration and Usage

> Skills let AI master specific domain workflows / specifications / scripts. Aligned with Claude Code's Agent Skills mechanism.

## I. What It Is

A skill is a `SKILL.md` file with frontmatter, placed in a designated folder. Upon application startup (project initialization), it **automatically scans**, injecting the skill's **name + description + path** into the system prompt (**progressive disclosure**—full text is not stuffed, saving tokens).

When AI determines a task is related to a skill, it will **use `read` to read the full `SKILL.md`**, and then execute according to the instructions inside. If the skill has accompanying scripts, AI will run them using `bash`/`pwsh` (paths are relative to the skill folder).

## II. Folder Conventions

| Scope | Path | Description |
|---|---|---|
| **Project-level** | `<project root>/.cuckoo/skills/<name>/SKILL.md` | Travels with the repository, shared by the team |
| **User-level** | `~/.cuckoo/skills/<name>/SKILL.md` | Common to all projects |

- Only scan **direct subdirectories** (one level) of the skills folder, non-recursively
- Each subdirectory must have a `SKILL.md`
- **Project-level takes priority on name collision** (overrides user-level)

## III. SKILL.md Format

```markdown
---
name: my-skill
description: A one-sentence description of what this skill does. Use when the user needs xxx.
when_to_use: When the user wants xxx
allowed-tools: read, edit, bash
---

# Skill Body

Write the specific workflows, standards, and examples here. The AI will read the full text and execute accordingly.

## Steps
1. ...
2. ...

## Associated Scripts
Run: `bash("node .cuckoo/skills/my-skill/run.js")`
```

### Frontmatter Fields

| Field | Required | Description |
|---|---|---|
| `name` | No | Skill name. Defaults to the **folder name** |
| `description` | No | Brief summary. Defaults to the **first paragraph** of the body. **Left empty, the skill is skipped** |
| `when_to_use` | No | Recommended usage scenario, combined with description |
| `allowed-tools` | No | Declare available tools (comma-separated). **Declaration only, not enforced** |

> description + when_to_use is truncated at a total of **1536 characters** (aligned with Claude Code).

## IV. How It Takes Effect

1. **Automatically scanned during project initialization**--injects the skill list into the system prompt
2. **After modifying skills**: Click the "**Send skill info**" button in the overlay panel to rescan and send the latest list to the AI

## V. Complete Example

`.cuckoo/skills/commit-helper/SKILL.md`：

```markdown
---
name: commit-helper
description: Generate a git commit message according to standards. Use when the user wants to commit code.
when_to_use: When the user says "commit"
allowed-tools: bash, read, grep
---

# Git Commit Helper

## Workflow
1. Use `bash("git status")` and `bash("git diff")` to check changes
2. Generate the message in **type(scope): summary** format
3. Use types: feat / fix / refactor / chore / docs
4. Execute `bash("git add -A && git commit -m '...'")`

## Standards
- Summary must not exceed 50 characters
- English description
```

## VI. Difference from Agents

| | Skill | Agent |
|---|---|---|
| **Essence** | **Workflow / knowledge** in current context | Sub-conversation in **independent context** |
| **Call Method** | AI `read`s `SKILL.md` itself | Delegated via `runAgent(name, task)` |
| **Context** | Reuses main conversation | Brand new and independent |
| **Applicability** | Standards, workflows, scripts | Large-scale search, independent subtasks |
