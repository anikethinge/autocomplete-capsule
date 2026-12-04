# OmniComplete (PS-07) — Offline-First Pure-English Autocomplete & Chrome Quick-Bar

An offline-first **Pure-English autocomplete and next-word prediction engine** built from scratch with zero runtime dependencies. It runs across **Chrome (Manifest V3 Extension)**, a **3-view Web Studio + Node.js HTTP API**, and a **macOS Electron + Swift Accessibility desktop HUD**.

---

## Quick Download & Install

- **GitHub Repository:** https://github.com/anikethinge/autocomplete-capsule
- **Chrome Extension ZIP (`v1.0.0`):** https://github.com/anikethinge/autocomplete-capsule/releases/download/v1.0.0/omnicomplete-chrome-extension-v1.0.0.zip
- **Full Source Code ZIP:** https://github.com/anikethinge/autocomplete-capsule/archive/refs/heads/main.zip

### 1. Chrome Extension (Zero Node.js Setup)
1. Download **`omnicomplete-chrome-extension-v1.0.0.zip`** from Releases *(or click **Code → Download ZIP** and extract)*.
2. Unzip the archive on your machine.
3. Open Chrome → `chrome://extensions` → enable **Developer mode** (top right).
4. Click **Load unpacked** and choose the extracted extension folder (or `apps/extension/` inside the full repository ZIP).

#### Keyboard Controls
- **`Tab`**: Accept suggestion `#1` and immediately chain into next-word prediction.
- **`Tab + 2..9`**: Directly insert suggestion `#2` through `#9` while keeping focus locked in chat/editor boxes (including SPAs like Google Gemini).
- **`+ More` button or `Ctrl+Space` / `↓`**: Expand up to **12** suggestions across the Core + Extended databases.
- **`Enter`**: Sends messages / inserts newlines normally and immediately dismisses the capsule.
- **`Esc`**: Mutes suggestions for the current word.

### 2. Web Studio & Local REST API (`Node.js 18+`)
```bash
npm start
# Open http://localhost:3000/apps/web/index.html
```

### 3. macOS Desktop App (Electron + Swift Accessibility Helper)
```bash
npm install
npm run desktop      # Run studio window + menubar tray + system HUD
npm run build:mac    # Package macOS .dmg installer into dist/
```

---

## 1. Problem Statement & Hackathon Pitch (Why Evaluators Care)

### Problem
Most modern AI autocomplete tools rely on cloud LLM endpoints:
- **Network Latency:** 200–800 ms per request makes typing feel sluggish.
- **Privacy Risk:** Every keystroke (emails, messages, passwords, documents) leaves the user's device.
- **Cost & Connectivity:** Fails offline and consumes API tokens on every character.

### Our Solution
**OmniComplete (PS-07)** implements custom data structures (**PrefixTrie + MaxHeap**, LRU cache, 2-stage transposition + Levenshtein recovery, bigram/trigram prediction, and adaptive click learning) in pure ES Modules:
- **55,102** validated Pure-English words (`20,118` Core + `34,984` More)
- **9,500** bigram keys (**66,620** word-to-word transitions)
- **514** contextual trigram entries across **125** phrase contexts
- **`0.000 ms`** cached p50 / **`0.080 ms`** p95 lookup latency at 100,000 words (**`61.3×` speedup** over `O(N·L)` linear scan, **`65.8%`** Trie key compression)
- **Zero telemetry leaves the device** — 100% local Chrome extension & desktop execution

---

## 2. Presentation / Slide Deck Outline (7 Slides)

1. **Slide 1 — Title & Hook:** *OmniComplete — Sub-Millisecond Offline English Autocomplete Across Every Browser Tab & Desktop App.*
2. **Slide 2 — The Problem:** Cloud autocomplete is slow (200–800 ms), expensive, privacy-invasive, and breaks offline; SPA editors (Gemini, Quill, React) often break `Tab` insertion.
3. **Slide 3 — Solution & Product Surfaces:** Chrome MV3 Floating Quick-Bar (`Tab` / `Tab+2..9`), 3-View Web Studio & Engine Lab, and macOS Electron + Swift AX HUD.
4. **Slide 4 — Core Algorithms & Data Structures:** Compressed `PrefixTrie` with `MaxHeap` best-first branch pruning, `updateFreq()` click learning, 2-stage typo recovery (`fastTypoCandidates()` + bounded `fuzzySearchTrie()`), and a 128-entry LRU query cache.
5. **Slide 5 — Multi-Signal Ranking & Next-Word Chaining:** Explain the 5 tiers (`trigger`, `trigram/bigram`, `exact + contractions`, `more`, `fuzzy`), the scoring equation, and chained prediction (`"What "` → `"movie "` → `"is "` → `"coming "` → `"next"`).
6. **Slide 6 — Browser Engineering Highlights:** Isolated Shadow DOM CSS with adaptive Light/Dark detection, `window`-level capture keyboard lock for Google Gemini, React native prototype setters, and `MutationObserver` + watchdog empty-box dismissal.
7. **Slide 7 — Measured Benchmarks & Verification:** **61.3×** speedup vs. linear scan at 100k words, **65.8%** Trie compression, **55,102** Pure-English words, **66,620** bigrams, and **14/14** automated tests passing.

---

## 3. Complete Tech Stack

| Layer | Technologies Used | Purpose |
|---|---|---|
| **Core Engine** | Node.js ES Modules (`packages/engine/`), `PrefixTrie` + `MaxHeap`, Bounded Levenshtein DP, `Map` LRU Cache | Fast prefix/context lookup & adaptive ranking with zero runtime npm dependencies |
| **Corpus Seeding** | Node `fetch` pipeline merging `dwyl/words_alpha.txt`, `google-10000-english/20k.txt`, `FrequencyWords/en_50k.txt`, Norvig `count_2w.txt` | Builds Core, More, Bigram, and Trigram pure-English JSON datasets + NSFW/non-English filtering |
| **Chrome Extension** | **Manifest V3**, Module Service Worker, `chrome.storage.sync` & `.local`, `chrome.scripting`, **Shadow DOM**, `MutationObserver` | Runs 100% offline using vendored assets inside `apps/extension/vendor/` |
| **Web Studio & API** | Native `node:http` server (`apps/api/server.js`), Vanilla HTML5/CSS3/ESM, `<canvas>` sparkline chart (`apps/web/`) | Live Writing Studio, 55k Dictionary Explorer, and real-time Engine Lab |
| **SQL Schema** | SQLite-compatible DDL (`apps/api/schema.sql`, `database.sql`) | Relational definition of `dictionary_words`, `bigrams`, `profile_triggers`, `telemetry_events` |
| **Desktop App** | **Electron 35** + `electron-builder` + **Swift** (`Cocoa`, `ApplicationServices`, `AXIsProcessTrusted`, `NSEvent`, `NSPasteboard`) | macOS tray app (`OC`), `⌘⇧Space` studio shortcut, transparent floating HUD (`hud.html`) |
| **Testing & Perf** | `node:assert/strict` (`tests/engine.test.js`), `node:perf_hooks` (`scripts/benchmark.js`) | Automated 14-test regression suite & 10k/50k/100k latency benchmark |

---

## 4. Architecture & Workflows

```mermaid
flowchart LR
    U["User Typing (Chrome / Studio / macOS)"] --> B["Debounce + Context Extraction (prev2, prev1, token)"]
    B --> C{"Query Cache Hit?"}
    C -- Yes --> OUT["Top 5 / 12 Ranked Suggestions"]
    C -- No --> T1["Tier 1: Profile Regex Triggers"]
    T1 --> T2["Tier 2: Trigrams + Bigrams + Trail Fallback"]
    T2 --> T3["Tier 3: Contractions + Exact PrefixTrie (MaxHeap)"]
    T3 --> T4["Tier 4: Lazy MoreTrie (34,984 words)"]
    T4 --> T5["Tier 5: O(len) Transpositions + Bounded Levenshtein DFS"]
    T5 --> RANK["Score & Sort -> Store in 128-entry LRU Cache"]
    RANK --> OUT
    OUT --> ACC["Tab / Click / Tab+2..9"]
    ACC --> LRN["learn() + Trie.updateFreq() + observeSentence() -> Persist State"]
```

### Workflow A — Chrome Extension (`apps/extension/`)
1. **Site & Input Guard (`sites.js`, `content.js`):** Evaluates site rules (`siteMode: "all"`, auto-selects tone: Gmail/Outlook/Docs/Notion/LinkedIn → `formal`; GitHub/GitLab/Linear/Stack Overflow → `tech`; WhatsApp/Slack/Discord/ChatGPT/Claude/Gemini → `neutral`), while excluding password/OTP/card inputs, native comboboxes, and browser IDEs (`vscode.dev`, `github.dev`, Monaco/CodeMirror).
2. **Lookup (`background.js`):** On input (`65 ms` debounce with monotonic `requestSeq`), sends `OMNI_SUGGEST` to the MV3 service worker. Core `dictionary.json` loads upfront; `more-dictionary.json` warms lazily in the background.
3. **Shadow DOM UI & Focus Lock (`content.js`):** Renders a slim rounded quick-bar inside an isolated `#omnicomplete-host` Shadow DOM anchored at the caret (mirror-measured coordinates + adaptive `detectIsLight` glass theme). Intercepts `Tab` and `Tab+2..9` on `window` in capture phase with `stopImmediatePropagation()` so Gemini/SPAs cannot steal tab focus.
4. **Atomic Insertion & Chained Prediction:** React `<input>`/`<textarea>` controls update via native prototype `value` property descriptors + `InputEvent`; Quill/contentEditable editors update atomically via Selection/Range replacement (`replaceContentEditableToken`). Accepting any chip immediately chains into next-word prediction.
5. **Clean Empty-Box Dismissal:** Uses `.cap[hidden] { display: none !important; }`, DOM clearing in `hide()`, `isBoxEmptyOrGone()` (including Quill `.ql-blank`), `MutationObserver`, `selectionchange`, and an active-only `100 ms` watchdog so cleared/submitted inputs never leave a stuck bar.

### Workflow B — Web Studio & Local REST API (`apps/api/`, `apps/web/`)
`server.js` boots `AutocompleteEngine` into memory (`loadMs ~40 ms`), loads `data/user-state.json`, and exposes:
- `GET /v1/health` — Dictionary sizes, Trie compression stats, and status
- `POST /v1/suggest` — Context suggestions (`{ text, limit, tone, includeMore, enableFuzzy, runBenchmark }`)
- `POST /v1/learn` — Updates click count, bigram/trigram transitions, and telemetry
- `POST /v1/words` & `DELETE /v1/words` — Adds Pure-English custom words or prunes words bottom-up
- `GET / PUT /v1/profile`, `GET / POST /v1/state`, `GET /v1/analytics` — Manages profile triggers, user learning export/reset, and analytics

### Workflow C — macOS Native Desktop App (`electron/`)
`main.cjs` launches a local server on `127.0.0.1:45777`, creates the Studio window (`⌘⇧Space`), tray icon (`OC`), transparent always-on-top HUD (`apps/web/hud.html`), and spawns `ax-watcher` (compiled from `ax-watcher.swift`). `ax-watcher.swift` captures global typing (`NSEvent`), tracks typed buffers per `bundleIdentifier`, emits `{ type: "cursor", snippet, x, y }` to Electron, and pastes accepted words via `NSPasteboard` + `System Events` while restoring the previous clipboard.

---

## 5. Algorithms & Scoring Formula

### Compressed `PrefixTrie` + `MaxHeap` (`packages/engine/trie.js`)
- Every node tracks `maxFreq` (highest frequency in its subtree).
- `searchPrefix(prefix, { maxCollect: 60, maxVisited: 450 })` walks down to the prefix node in `O(|prefix|)`, then pops children from a `MaxHeap` ordered by `maxFreq` so highest-value words surface first without enumerating all descendants.
- `updateFreq(key, newFreq)` propagates user click boosts back up the Trie path so personal preferences win future heap pruning.
- `delete(key)` removes orphan leaf-to-branch nodes bottom-up and recomputes `maxFreq`.

### Multi-Signal Ranking Equation (`packages/engine/index.js`)
```text
Score = (baseScore + clickScore + recencyScore + bigramScore + trigramScore) × contextMultiplier − penalty
```
- `baseScore = log2(1 + freq)`
- `clickScore = 3.4 × log2(1 + 2 × userClicks)`
- `recencyScore = 2.6 × exp(-0.08 × hoursAgo)`
- `bigramScore = log2(1 + bigramCount) × (3.2 if bigram tier else 1.25)`
- `trigramScore = log2(1 + trigramCount) × 4.1`
- `contextMultiplier = 1.30` when entry tone/category matches the active tone (`formal`, `tech`, `academic`), else `1.0`
- `penalty`: `3.2 × editDistance` for fuzzy matches; `1.8` for low-confidence stop-word bigrams (`bigramBoost < 90`)

### 2-Stage Typo Recovery
1. **`fastTypoCandidates()`:** Checks `O(len)` adjacent transpositions (`"teh"` → `"the"`, `"becuase"` → `"because"`) and 1-char deletions directly in `wordMap` / `moreWordMap`.
2. **`fuzzySearchTrie()`:** Bounded Levenshtein DP (`1` edit for length `<= 4`, `2` edits for `>= 5`) with first-character branch prioritization and `maxVisited = 900`.

---

## 6. Benchmarks & Verification Results

### Benchmark (`npm run bench`)
| Dictionary Size | Build Time | Trie p50 (cached) | Trie p95 | Linear `O(N·L)` p50 | Speedup | Trie Compression |
|---:|---:|---:|---:|---:|---:|---:|
| 10,000 words | 8.40 ms | 0.000 ms | 0.116 ms | 0.032 ms | **32.0×** | 61.1% |
| 50,000 words | 19.06 ms | 0.000 ms | 0.114 ms | 0.052 ms | **52.1×** | 65.8% |
| 100,000 words | 16.48 ms | 0.000 ms | 0.080 ms | 0.061 ms | **61.3×** | 65.8% |

### Automated Test Suite (`npm test` — 14/14 Passing)
Tests cover ranked prefix lookup, sentence-start capitalization & whitespace safety, Levenshtein + fast transposition typo recovery, personal profile triggers, bigrams & 3-word trigrams, formal/tech/academic tone boosts, contractions (`"cant"` → `"can't"`), click learning & passive `observeSentence()`, bottom-up Trie deletion pruning, pure-English corpus validation (zero Hinglish/NSFW tokens), `"More"` DB expansion, Chrome site targeting rules, article continuations (`"write a "`), and unseen-word flow fallbacks.

---

## 7. Complete File Directory

- **Core Engine (`packages/engine/`)**
  - `trie.js` — `TrieNode`, `MaxHeap`, `PrefixTrie` (`insert`, `searchPrefix`, `updateFreq`, `delete`, `getStats`), `fuzzySearchTrie()`.
  - `index.js` — `AutocompleteEngine`, `TRIGGER_RULES`, `CONTRACTIONS`, `TRAIL_FALLBACK`, `fastTypoCandidates()`, `scoreCandidate()`, LRU cache, `learn()`, `observeSentence()`.
- **Chrome Extension (`apps/extension/`)**
  - `manifest.json` — Manifest V3 definition (`storage`, `activeTab`, `scripting`, all-frame `content.js`).
  - `sites.js` — `RECOMMENDED_SITES`, `EXCLUDED_HOSTS`, `DEFAULT_CONFIG`, `evaluateSite()`.
  - `background.js` — Offline MV3 service worker loading Core + lazy More DB and handling popup/content messages.
  - `content.js` — Shadow DOM UI capsule, `window` capture keyboard handler, caret mirror locator, SPA/Quill/React safe insertion, empty-box observers.
  - `popup.html` & `popup.js` — Extension popup with segmented controls, site status, pause/snooze, and inline Quick Test sandbox.
  - `vendor/` — Offline mirrors of `packages/engine/*` and `data/*` copied by `npm run sync:ext`.
- **Web Studio & REST API (`apps/web/`, `apps/api/`)**
  - `apps/api/server.js` — Zero-dependency HTTP REST API & static file server.
  - `apps/api/schema.sql` & `database.sql` — SQL table schemas for dictionary, bigrams, triggers, and telemetry.
  - `apps/web/index.html`, `styles.css`, `app.js` — 3-view editorial studio (**Writing Studio**, **Dictionary & Chrome**, **Engine Lab**).
  - `apps/web/hud.html` — Translucent Electron overlay HUD.
- **macOS Desktop (`electron/`)**
  - `main.cjs` — Electron main process (`45777` local HTTP server, tray, `⌘⇧Space` global shortcut, HUD placement).
  - `ax-watcher.swift` & `ax-watcher` — Swift global keystroke monitor & clipboard-safe insertion helper.
- **Data, Scripts & Tests (`data/`, `scripts/`, `tests/`)**
  - `scripts/seed.js` — Pure-English dataset generator + NSFW/non-English filter (`npm run seed`).
  - `scripts/benchmark.js` — Trie vs. Linear Scan latency benchmark (`npm run bench`).
  - `tests/engine.test.js` — 14-test verification suite (`npm test`).
  - `data/dictionary.json`, `more-dictionary.json`, `bigrams.json`, `trigrams.json`, `user-state.json` — Seeded English data & persisted learning state.

---

## 8. Likely Hackathon Judge Q&A

- **"How does your Trie beat naive array scanning?"**
  `PrefixTrie` shares prefix nodes (**65.8%** memory reduction on raw prefix chars) and annotates every node with `maxFreq`, allowing a `MaxHeap` to traverse only top-probability subtrees rather than scanning tens of thousands of entries (**61.3×** speedup at 100k words), while repeated keystrokes hit a 128-entry LRU cache in `0.000 ms`.
- **"What makes the Chrome extension work reliably in Gmail and Google Gemini?"**
  React ignores `.value = ...` and SPAs hijack `Tab`. OmniComplete intercepts keyboard events on `window` in capture phase with `stopImmediatePropagation()`, uses native `HTMLInputElement`/`HTMLTextAreaElement` prototype setters for controlled inputs, uses Selection/Range replacement on `contentEditable`/Quill boxes, and monitors `.ql-blank` + `MutationObserver` so the bar disappears cleanly whenever text is cleared or sent.
- **"How does it personalize without a backend database?"**
  `learn()` updates `userClicks`, `lastUsedAt`, Trie `maxFreq` via `updateFreq()`, and bigram/trigram counts, while passive `observeSentence()` learns multi-word phrases as you finish typing words—all persisted locally in `chrome.storage.local` (extension) or `data/user-state.json` (API/Electron).

---

## License
MIT License — see [LICENSE](./LICENSE).
