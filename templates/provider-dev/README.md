# Custom Platform Provider Development Guide

> Open this folder as the **project folder**, and let Cuckoo's AI help you write a **Provider**--
> Enabling Cuckoo to support any AI chat website (beyond the built-in DeepSeek / Claude / ChatGPT).

---

## I. What is this

Cuckoo Code relies on **Provider (platform adapter)** to operate an AI website: find input box, send message, recognize page, and get AI response.

Built-in DeepSeek / Claude / ChatGPT. **This folder is used to develop your own Provider**--such as supporting a domestic large model, internal company tool, or vertical AI website.

---

## 2. How to use (User perspective)

1. Open this folder (`provider-dev/`) as the **project folder** in Cuckoo
2. Tell the AI: **"Help me write a Provider for xxx platform"** (attach website address)
3. AI reads this file -> guides you to fill in selectors -> outputs `my-platform.js`
4. Click **"Import Custom Provider"** in Cuckoo "New Window -> Platform Selection Page", and select that `.js` file
5. Afterwards, you can use it just like a built-in platform

---

## 3. Must-read for AI: Provider interface

> Before writing a Provider, the AI **must read this section completely**.

### Required fields (Import fails if any is missing)

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier (English, no spaces), e.g., `my-platform` |
| `name` | string | Display name, e.g., `My Platform` |
| `homeUrl` | string | Homepage address, opened by default in new window |
| `sessionUrlBase` | string | Session URL prefix, e.g., `https://x.com/chat/` |
| `matchesUrl(url)` | function | Check whether URL belongs to this platform, returns boolean |
| `extractSessionId(url)` | function | Extract session ID from URL, returns string or null |

### Optional fields (Recommended implementation)

| Field | Type | Description |
|---|---|---|
| `useIntercept` | boolean | Whether to use network interception for responses (default false = DOM scraping) |
| `getHookSource()` | function | **Must be implemented** when interception is enabled, returns self-contained source code string |
| `findInput()` | function | Returns visible input box element |
| `findSendButton()` | function | Returns visible and enabled send button |
| `extractUserInfo()` | function | Returns currently logged-in username (used for window title) |
| `homeUrlPattern` | RegExp | Homepage regex (used for "homepage mode") |
| `isElementVisible(el)` | function | Whether element is visible |

### Complete type definition

See `src/providers/types.ts` (in this repository).

---

## 4. Two modes: DOM scraping vs. Network interception

| | DOM scraping (Default) | Network interception (Recommended) |
|---|---|---|
| **Principle** | Read rendered response DOM from page | Wrap `fetch`/`XHR`, parse SSE stream |
| **Pros** | Simple, no need to analyze network | Get **complete** text (including markdown, thinking), stable |
| **Cons** | May be incomplete (streaming/virtual list/rich text) | Need to know how to read Network panel |
| **Implementation** | Only write `findInput`, etc. | Additionally implement `getHookSource()` |

**Suggestion**: Start with a DOM version following `examples/simple.js` to get it running; upgrade to `examples/intercept.js` when better results are needed.

---

## 5. Steps for AI to write a Provider

1. **Ask user**: What is the target website URL? What does the homepage look like?
2. **Check DOM** (Crucial):
   - Have user press `F12` to open developer tools
   - Find **input box**: Select in Elements panel -> note its tag/class/placeholder
   - Find **send button**: Note its tag/aria-label/data-testid
   - Note **session URL format** (e.g., `/chat/abc123`)
3. **Write file**: Copy `provider.template.js` -> fill in the above information
4. **(Advanced) Network interception**: Have user send a message in the Network panel, find the request that returns the response
   - Look at its **response format** (SSE? JSON?)
   - Look at which field contains the text in the **data: line**
5. **Self-check**: Go through "6. Checklist"

> ⚠️ **Do not hardcode hash class names** (such as `._9d8da05`)—they **change with platform releases**.
> Prefer: semantic class names (such as `.ds-think-content`), `aria-label`, `data-testid`, `placeholder`, `role`.

---

## VI. Checklist (Must check after completion)

- [ ] `id` / `name` / `homeUrl` / `sessionUrlBase` are all non-empty strings
- [ ] `matchesUrl` / `extractSessionId` are functions
- [ ] `matchesUrl` returns true for the target domain
- [ ] `extractSessionId` can correctly extract from the session URL
- [ ] `findInput` can find the input box (selectors ordered by priority, fallback `textarea` / `[contenteditable]`)
- [ ] `findSendButton` can find the button (with `disabled` check)
- [ ] If `useIntercept: true` → `getHookSource` is implemented and **self-contained** (does not require externals)
- [ ] No hardcoded hash class names

---

## VII. Import Method

1. Cuckoo → New Window (or platform selection page)
2. Click "**Import Custom Provider**" → Select your `.js` file
3. After importing, it will be **copied** to the user folder (deleting the source file has no effect)
4. Your platform appears in the platform list → Select it

**Replace**: After modifying the `.js` file and re-importing, a prompt will appear saying "Already exists, overwrite?", just select overwrite.

---

## VIII. Debugging Tips

| Issue | What to do |
|---|---|
| Input box not found | F12 to inspect selector; confirm element is `visible` (not `display:none`) |
| No response after sending | Check if `findSendButton` found the button; or press Enter |
| Intercept not receiving reply | Confirm if `TARGET` interface path is correct (check in Network panel); confirm response is SSE |
| Incomplete reply | Check SSE parsing: `data:` lines, `[DONE]` marker, incremental field names |
| Stops working after platform update | Hash class names changed → Switch to semantic selectors |

**Logs**: Cuckoo's window has a `wyp/log/` folder where you can see `[Cuckoo Code][hook]` logs.

---

## IX. Reference Files

| File | Purpose |
|---|---|
| `provider.template.js` | Template (copy it to start writing) |
| `examples/simple.js` | Simplest DOM version example |
| `examples/intercept.js` | Network interception version example |
| `src/providers/types.ts` | Interface type definitions (this repository) |
| `src/providers/deepseek.ts` | Built-in DeepSeek (complex reference) |
| `src/providers/hooks/deepseek.ts` | DeepSeek network interception implementation (advanced reference) |

---

## X. Final Prompt for AI

After finishing, **output the complete code to the user**, along with:
1. The `id` of this Provider (the name displayed in the platform list after import)
2. Things the user needs to pay attention to (e.g., "The send button requires manually changing the selector")
3. How to test (open website → send message → see if there is a reply)
