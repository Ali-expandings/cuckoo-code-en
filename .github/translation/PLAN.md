# Plan: Cuckoo Code in English, updated by itself

Upstream: `wangyongpeng90/cuckoo-code` (GPL-3.0). Checked against v0.9.4 on 1 Dec 2026.

## 0. The one rule
The model translates short texts. It never sees, edits or runs code. Scripts do everything else and refuse to release when a check fails.

## 1. Index: what happens on every update
| Step | Who | What | Passes when |
|---|---|---|---|
| 1 | GitHub, every 6 h | `check`: newest upstream release | tag is valid and not released here yet |
| 2 | script | `cli.mjs status`: collect every Chinese text outside comments | always |
| 3 | **Gemini** | translate only texts missing from `i18n/memory.json`, 40 at a time, with `prompts/translate.md` | section 2 accepts every text |
| 4 | script | `cli.mjs apply`: put English in, point updates at this repo, remove upstream workflows | files parse |
| 5 | script | `cli.mjs verify`: compare code shape with the original | only texts differ, no Chinese left |
| 6 | GitHub | typecheck, and upstream's own tests on the original and the English tree | no new failure except tests that expect Chinese wording |
| 7 | GitHub | build Windows x64, macOS arm64, macOS x64 | packages exist |
| 8 | GitHub | start each app, read its window | it opens and shows no Chinese |
| 9 | GitHub | commit source to `main`, tag, publish release | all installers present |
| x | GitHub | any failure: open an issue, release nothing | the last good version stays online |

## 2. Index: what the model's answer must satisfy (checked by code)
1. Same inserted values `<x0/>`, same `{names}`, same `code`, URLs, options and file names.
2. No Chinese characters or punctuation.
3. Same number of lines, same code fences, same HTML tags.
4. "Answer in Chinese" became "answer in English".
5. Not empty, not padded, not far too long.

A rejected text goes back with the reason: 40, 12, 4, then 1 at a time, then to the next model in `config.json`. Free daily quota used up: progress is saved and the next run continues.

## 3. Index: what can go wrong, and the answer
| Upstream change | Answer |
|---|---|
| New or changed wording | step 3, a typical release has fewer than 60 |
| Code compares against Chinese text (a website button, its own error) | found by the TypeScript checker. Website text stays Chinese. Own error texts get the English added to the pattern. Anything unclear stays Chinese and is listed in the release notes |
| A small patch in `i18n/rules.json` no longer fits | warning in the release notes, build continues |
| `package.json` build section changed | build stops, so the app can never update to the Chinese one |
| A model is retired | next model in `config.json`; none left: the error lists what exists |
| Upstream tests newly fail | build stops |
| Upstream licence changes | not checked: look at it yourself |

## 4. Setup, once
1. Create the public repo `cuckoo-code-en` and push this folder.
2. Add the repository secret `GEMINI_API_KEY` (free key from aistudio.google.com/apikey).
3. Actions > Release > Run workflow. Tick `dry_run` first to test every build without a key.
4. Run it again without `dry_run`. The first run translates about 5,600 texts and may take more than one day on the free quota.

## 5. If a human or an agent has to repair something
Do these in order, change nothing else.
1. Open the issue, read the first `::error::` line.
2. "could not be translated": open `i18n/failed.json`, write the English into `i18n/memory.json` (`"Chinese": "English"`).
3. "comparison kept as is" and the feature is broken: add a line to `matchers` or `patches` in `i18n/rules.json`.
4. "build section changed shape": update `brand()` in `tools/cli.mjs`.
5. A wrong English wording: edit it in `i18n/memory.json`.
6. `cd .github/translation/tools && npm ci && node --test test.mjs`, push, run the workflow with `force`.
