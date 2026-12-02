# Rules Configuration and Usage

> Rules allow the AI to see corresponding project constraints **only when reading related files**. Aligned with Claude Code's `.claude/rules/` mechanism.

## I. What It Is

Rules are Markdown with frontmatter, placed in a convention directory. Divided into two types:

| Type | When it takes effect |
|---|---|
| **Has `paths`** | Injected only when AI **reads (read) matching files** |
| **No `paths`** | Injected during initialization (**always applicable**, same treatment as CUCKOO.md) |

**Core Value**: As projects grow and rules multiply--no need to stuff all constraints into the AI at once. **Modify infra layer code, get infra rules**; modify frontend, get frontend rules.

## II. Folder Conventions

| Scope | Path | Description |
|---|---|---|
| **Project-level** | `<project root>/.cuckoo/rules/<name>.md` | Follows repository, shared by team |
| **User-level** | `~/.cuckoo/rules/<name>.md` | Common to all projects |

- Scan `.md` files under the rules directory (one level)
- **Rules with the same name both take effect** (user-level + project-level do not overwrite, distinguished by **path**)

## III. Rule File Format

```markdown
---
name: api-rules
paths:
  - "src/api/**/*.ts"
  - "src/routes/**/*.ts"
---

# API Development Rules

- All interfaces must validate input parameters
- Use a unified error response format
```

### Frontmatter Fields

| Field | Required | Description |
|---|---|---|
| `name` | No | Rule name. Defaults to **file name** |
| `paths` | No | Applicable path (glob array). **Omitted -> Always takes effect** |

- `paths` supports `**` (cross-hierarchy), `*` (single layer), `{}` (braces, e.g. `src/**/*.{ts,tsx}`)
- Relative paths are based on the **project root folder**

## 4. Two Rule Injection Methods

### With `paths`: Injected when the AI reads a matching file

| Hit Count | AI Receives |
|---|---|
| **First Time** | **Full text** of the rule + rule file path |
| **Subsequent** | Rule **name + path** (reminds the AI to `read` when needed) |

**Deduplication**: The full text of the same rule is injected only once in the **same conversation** (it will be injected again in a new conversation).
**Injection Position**: Appended to the **beginning** of the tool result (won't be cut off during truncation).

**Example of what the AI actually sees** (reading `src/api/user.ts`):

```
[Rule "api-rules" | Path C:\Project\.cuckoo\rules\api-rules.md]
# API Development Rules
- All interfaces must validate input parameters

<path>src/api/user.ts</path>
...file content...
```

### Without `paths`: Injected during initialization

Rules without `paths` are injected into the "**## Project Rules**" section of the system prompt during **project initialization**—just like `CUCKOO.md`, **always applicable**.

## V. Complete Example

`.cuckoo/rules/test.md` (only takes effect when reading test files):

```markdown
---
name: test
paths:
  - "test/**/*.js"
---

# Test Rules

- Write only real integration tests, avoid deep mocks
- Prioritize covering failed paths
```

`.cuckoo/rules/global.md` (no `paths`, always active):

```markdown
---
name: global
---

# General Rules

- Code comments in English
- Commit messages follow Conventional Commits
```

## 6. Differences from Skill / Agent

| | Rules | Skill | Agent |
|---|---|---|---|
| **Essence** | Project **constraints** (when to obey) | Domain **workflow/knowledge** | Sub-conversation with **independent context** |
| **Trigger** | When reading matching files (`paths`) | When AI determines the task is relevant, `read` | Delegated via `runAgent` |
| **Injection** | Tool result / System prompt | System prompt (summary) | System prompt (summary) |

**Quick Memory**: Rules = "**What to watch out for when modifying this**"; Skill = "**How to do this type of task**"; Agent = "**Send someone to do it independently**".
