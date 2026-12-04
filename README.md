# OmniComplete — Pure-English Trie Autocomplete & Chrome Quick-Bar

A fast, offline-first **Pure-English autocomplete engine** powered by a compressed `PrefixTrie`, bigram/trigram context prediction, fast transposition & Levenshtein typo recovery, passive learning, a **Chrome Manifest V3 quick-bar extension**, a **3-view Web Studio**, and a **macOS Electron app**.

- **Core + Extended Lexicon:** **55,102** verified pure-English words (`20,118` Core + `34,984` More)
- **Context Prediction:** **9,500** bigram keys (**66,620** pairs) + **514** contextual trigram entries
- **Lookup Speed:** Sub-millisecond cached queries (`0.000 ms` p50 cache hit / `0.073 ms` p95 at 100k words; `65.8%` Trie compression)

---

## Quick Install (Download & Use)

### 1. Chrome Extension (Zero Node.js Setup)
1. Download **`omnicomplete-chrome-extension-v1.0.0.zip`** from [**Releases**](https://github.com/anikethinge/autocomplete-capsule/releases) *(or click **Code → Download ZIP** and extract)*.
2. Unzip the archive on your computer.
3. Open Chrome and navigate to `chrome://extensions`.
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked** and select the extracted folder (or `apps/extension/` if you downloaded the full repository ZIP).

#### Keyboard Controls
- **`Tab`**: Insert the highlighted `#1` suggestion (chains automatically into next-word prediction).
- **`Tab + 2..9`**: Insert suggestion `#2` through `#9` directly.
- **`+ More` button or `Ctrl+Space` / `↓`**: Expand the shelf up to 12 suggestions across Core + More dictionaries.
- **`Enter`**: Sends messages / inserts newlines normally and clears the capsule.
- **`Esc`**: Dismisses the capsule for the current word.

---

### 2. Web Writing Studio & Local HTTP API
Requires Node.js `18+` (no external npm packages required for the server or engine):

```bash
npm start
```

Open `http://localhost:3000/apps/web/index.html`.

#### Endpoints
- `GET /v1/health` — Dictionary, Trie compression, and server health stats
- `POST /v1/suggest` — Context-aware suggestions `{ text, limit, tone, includeMore }`
- `POST /v1/learn` & `POST /v1/words` — Adaptive ranking and custom vocabulary CRUD

---

### 3. macOS Desktop App (Electron)
```bash
npm install
npm run desktop
```

To build a macOS `.dmg` installer into `dist/`:
```bash
npm run build:mac
```

---

## Development & Tests
```bash
npm test         # Run the 14-test unit suite
npm run bench    # Run PrefixTrie vs. Linear Scan benchmark (10k / 50k / 100k)
npm run seed     # Rebuild Core, More, Bigram, Trigram JSONs and sync extension vendor/
```

## License
MIT License — see [LICENSE](./LICENSE).
