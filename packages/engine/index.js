import { PrefixTrie, fuzzySearchTrie } from "./trie.js";

export const DEFAULT_PROFILE = {
  name: "Aniket Hinge",
  email: "aniket.hinge@example.com",
  phone: "+91 98765 43210",
  college: "Polaris School of Technology, Bengaluru",
  github: "https://github.com/anikethinge",
  city: "Bengaluru",
};

const PURE_ENGLISH_INPUT_RE = /^(?:[ai]|[a-z]{2,24}(?:[-'][a-z]{1,14})?)$/;

const TRAIL_FALLBACK = {
  neutral: ["is", "the", "and", "to", "in", "for", "with", "that", "on", "can"],
  formal: ["is", "will", "the", "regarding", "please", "with", "for", "and", "to", "in"],
  tech: ["is", "with", "for", "using", "in", "to", "and", "the", "that", "can"],
  academic: ["is", "of", "the", "in", "that", "with", "for", "and", "to", "as"],
};

function fastTypoCandidates(wordMap, moreWordMap, query) {
  const out = [];
  const seen = new Set([query]);
  const pushIfValid = (cand) => {
    if (seen.has(cand)) return;
    seen.add(cand);
    const entry = wordMap.get(cand) || moreWordMap.get(cand);
    if (entry) out.push({ entry, distance: 1 });
  };
  for (let i = 0; i < query.length - 1; i++) {
    if (query[i] === query[i + 1]) continue;
    pushIfValid(query.slice(0, i) + query[i + 1] + query[i] + query.slice(i + 2));
  }
  if (query.length >= 4) {
    for (let i = 0; i < query.length; i++) {
      pushIfValid(query.slice(0, i) + query.slice(i + 1));
    }
  }
  return out;
}

const TRIGGER_RULES = [
  { regex: /(?:my\s+name\s+is|hello,?\s+(?:i\s+am|i'm))\s*$/i, field: "name", label: "Personal Name" },
  { regex: /(?:my\s+email(?:\s+id|\s+address)?\s+is|email\s+me\s+at|reach\s+me\s+at)\s*$/i, field: "email", label: "Email Address" },
  { regex: /(?:my\s+(?:phone|number|mobile)\s+is|call\s+me\s+at)\s*$/i, field: "phone", label: "Phone Number" },
  { regex: /(?:my\s+college\s+is|i\s+study\s+at|student\s+at)\s*$/i, field: "college", label: "College / Org" },
  { regex: /(?:my\s+github(?:\s+is)?|github\.com\/)\s*$/i, field: "github", label: "GitHub URL" },
  { regex: /(?:i\s+live\s+in|based\s+in)\s*$/i, field: "city", label: "Current City" },
  { regex: /(?:best\s+regards,|warm\s+regards,|kind\s+regards,|sincerely,)\s*$/i, field: "name", label: "Sign-Off" },
];

const CONTRACTIONS = {
  im: "I'm",
  ive: "I've",
  ill: "I'll",
  id: "I'd",
  dont: "don't",
  doesnt: "doesn't",
  didnt: "didn't",
  cant: "can't",
  wont: "won't",
  wouldnt: "wouldn't",
  couldnt: "couldn't",
  shouldnt: "shouldn't",
  isnt: "isn't",
  arent: "aren't",
  wasnt: "wasn't",
  werent: "weren't",
  havent: "haven't",
  hasnt: "hasn't",
  hadnt: "hadn't",
  youre: "you're",
  youve: "you've",
  youll: "you'll",
  youd: "you'd",
  theyre: "they're",
  theyve: "they've",
  theyll: "they'll",
  weve: "we've",
  thats: "that's",
  whats: "what's",
  whos: "who's",
  heres: "here's",
  theres: "there's",
  wheres: "where's",
  lets: "let's",
  shes: "she's",
  hes: "he's",
};

const STOP_WORDS = new Set(["the", "and", "of", "in", "a", "an", "to", "is", "it", "for", "on", "with", "that", "as"]);

export function isPureEnglishWord(word) {
  const clean = String(word || "").toLowerCase().trim();
  return Boolean(clean && PURE_ENGLISH_INPUT_RE.test(clean));
}

export function linearPrefixScan(entriesArray, prefix, limit = 8) {
  const norm = (prefix || "").toLowerCase();
  if (!norm) return [];
  const matched = [];
  for (let i = 0; i < entriesArray.length; i++) {
    if (entriesArray[i].word.startsWith(norm)) matched.push(entriesArray[i]);
  }
  matched.sort((a, b) => b.freq - a.freq || a.word.length - b.word.length);
  return matched.slice(0, limit);
}

function formatDisplayCase(text, { capitalizeFirst = false } = {}) {
  if (!text) return text;
  if (text === "i") return "I";
  if (/^i'[a-z]+$/i.test(text)) return "I" + text.slice(1).toLowerCase();
  if (capitalizeFirst && /^[a-z]/.test(text)) {
    return text[0].toUpperCase() + text.slice(1);
  }
  return text;
}

function isSentenceStart(raw, activeToken) {
  const beforeActive = activeToken ? raw.slice(0, raw.length - activeToken.length) : raw;
  const trimmed = beforeActive.replace(/\s+$/, "");
  if (!trimmed) return true;
  if (/[.!?]$/.test(trimmed)) return true;
  if (/\n$/.test(beforeActive)) return true;
  return false;
}

function scoreCandidate(
  entry,
  { tier = "exact", editDistance = 0, activeTone = "neutral", bigramBoost = 0, trigramBoost = 0, fromMore = false, nowMs = Date.now() } = {}
) {
  const baseScore = Math.log2(1 + Math.max(1, entry.freq || 100));
  const clicks = Math.max(0, entry.userClicks || 0);
  const clickScore = clicks > 0 ? 3.4 * Math.log2(1 + clicks * 2) : 0;
  const hoursAgo = entry.lastUsedAt > 0 ? Math.max(0, (nowMs - entry.lastUsedAt) / 3600000) : Infinity;
  const recencyScore = Number.isFinite(hoursAgo) ? 2.6 * Math.exp(-0.08 * hoursAgo) : 0;
  const bigramScore = bigramBoost > 0 ? Math.log2(1 + bigramBoost) * (tier === "bigram" ? 3.2 : 1.25) : 0;
  const trigramScore = trigramBoost > 0 ? Math.log2(1 + trigramBoost) * 4.1 : 0;

  let ctx = 1.0;
  const reasons = [];
  if (clicks > 0) reasons.push(`Learned (${clicks}×)`);
  if (activeTone === "formal" && (entry.tone === "formal" || entry.category === "business")) {
    ctx *= 1.3;
    reasons.push("Formal tone 1.30×");
  } else if (activeTone === "tech" && (entry.category === "tech" || entry.tone === "tech")) {
    ctx *= 1.3;
    reasons.push("Developer tone 1.30×");
  } else if (activeTone === "academic" && (entry.category === "academic" || entry.tone === "academic")) {
    ctx *= 1.3;
    reasons.push("Academic tone 1.30×");
  }
  if (trigramScore > 0) reasons.push(`Context phrase +${trigramScore.toFixed(1)}`);
  else if (bigramScore > 0) reasons.push(`Bigram +${bigramScore.toFixed(1)}`);
  if (fromMore) reasons.push("More English DB");

  let penalty = 0;
  if (tier === "fuzzy") {
    penalty = 3.2 * Math.max(1, editDistance);
    reasons.push(`Typo recovery d=${editDistance} (−${penalty.toFixed(1)})`);
  } else if ((tier === "bigram" || tier === "trigram") && STOP_WORDS.has(entry.word) && trigramBoost === 0 && bigramBoost < 90) {
    penalty += 1.8;
  } else if (tier === "exact") {
    reasons.push(fromMore ? "Extended prefix match" : "Exact prefix match");
  }

  const total = Number(Math.max(0.1, (baseScore + clickScore + recencyScore + bigramScore + trigramScore) * ctx - penalty).toFixed(2));
  return {
    total,
    breakdown: {
      baseScore: Number(baseScore.toFixed(2)),
      clickScore: Number(clickScore.toFixed(2)),
      recencyScore: Number(recencyScore.toFixed(2)),
      bigramScore: Number((bigramScore + trigramScore).toFixed(2)),
      contextMultiplier: Number(ctx.toFixed(2)),
      fuzzyPenalty: Number(penalty.toFixed(2)),
      reasons,
    },
  };
}

function nowPerf() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export class AutocompleteEngine {
  constructor({ profile = DEFAULT_PROFILE } = {}) {
    this.exactTrie = new PrefixTrie();
    this.moreTrie = new PrefixTrie();
    this.bigrams = new Map();
    this.trigrams = new Map();
    this.learnedNgrams = { bigrams: [], trigrams: [] };
    this.profile = { ...DEFAULT_PROFILE, ...profile };
    this.wordMap = new Map();
    this.moreWordMap = new Map();
    this.entriesArray = [];
    this._cache = new Map();
    this.telemetry = {
      totalQueries: 0, totalAccepts: 0, totalCharsSaved: 0,
      trieMsHistory: [], linearMsHistory: [],
    };
  }

  _clearCache() {
    this._cache.clear();
  }

  setProfile(updates) {
    this.profile = { ...this.profile, ...updates };
    this._clearCache();
  }

  loadAll({ dictionary = [], moreDictionary = [], bigrams = {}, trigrams = {} } = {}) {
    const t0 = nowPerf();
    for (const raw of dictionary) this.addWord(raw, { rebuildArray: false });
    this.loadMoreDictionary(moreDictionary, { rebuildArray: false });
    this.entriesArray = Array.from(this.wordMap.values());

    for (const [prev, pairs] of Object.entries(bigrams || {})) {
      const p = prev.toLowerCase();
      if (!/^[a-z]{1,24}(?:'[a-z]{1,4})?$/.test(p)) continue;
      const m = this.bigrams.get(p) || new Map();
      for (const [next, count] of pairs) {
        const nw = next.toLowerCase();
        if (!/^[a-z]{1,24}(?:'[a-z]{1,4})?$/.test(nw)) continue;
        m.set(nw, (m.get(nw) || 0) + count);
      }
      if (m.size) this.bigrams.set(p, m);
    }

    for (const [ctx, pairs] of Object.entries(trigrams || {})) {
      const key = ctx.toLowerCase().trim();
      if (!key) continue;
      const m = this.trigrams.get(key) || new Map();
      for (const [next, count] of pairs) {
        const nw = next.trim();
        if (nw) m.set(nw, (m.get(nw) || 0) + count);
      }
      if (m.size) this.trigrams.set(key, m);
    }

    const loadMs = Number((nowPerf() - t0).toFixed(2));
    this._clearCache();
    return {
      wordCount: this.wordMap.size,
      coreWordCount: this.wordMap.size,
      moreWordCount: this.moreWordMap.size,
      totalWordCount: this.wordMap.size + this.moreWordMap.size,
      bigramCount: this.getBigramCount(),
      trigramCount: this.getTrigramCount(),
      loadMs,
      trieStats: this.exactTrie.getStats(),
      moreTrieStats: this.moreTrie.getStats(),
    };
  }

  loadMoreDictionary(moreDictionary = [], { rebuildArray = false } = {}) {
    if (!Array.isArray(moreDictionary) || !moreDictionary.length) return 0;
    let added = 0;
    for (const raw of moreDictionary) {
      if (!raw || !raw.word) continue;
      const word = String(raw.word).toLowerCase().trim();
      if (!isPureEnglishWord(word) || this.wordMap.has(word)) continue;
      const entry = {
        word,
        freq: Number(raw.freq ?? 65),
        category: raw.category || "general",
        tone: raw.tone || "neutral",
        userClicks: Number(raw.userClicks ?? 0),
        lastUsedAt: Number(raw.lastUsedAt ?? 0),
        isCustom: false,
        fromMore: true,
      };
      this.moreWordMap.set(word, entry);
      this.moreTrie.insert(word, entry);
      added += 1;
    }
    if (rebuildArray) this.entriesArray = Array.from(this.wordMap.values());
    this._clearCache();
    return added;
  }

  getBigramCount() {
    let n = 0;
    for (const m of this.bigrams.values()) n += m.size;
    return n;
  }

  getTrigramCount() {
    let n = 0;
    for (const m of this.trigrams.values()) n += m.size;
    return n;
  }

  getTotalWordCount() {
    return this.wordMap.size + this.moreWordMap.size;
  }

  addWord(raw, { rebuildArray = true } = {}) {
    if (!raw || !raw.word) return null;
    const word = String(raw.word).toLowerCase().trim();
    if (!isPureEnglishWord(word)) return null;
    const ex = this.wordMap.get(word) || this.moreWordMap.get(word);
    if (this.moreWordMap.has(word)) {
      this.moreTrie.delete(word, word);
      this.moreWordMap.delete(word);
    }
    const entry = {
      word,
      freq: Number(raw.freq ?? ex?.freq ?? 500),
      category: raw.category || ex?.category || "general",
      tone: raw.tone || ex?.tone || "neutral",
      userClicks: Number(raw.userClicks ?? ex?.userClicks ?? 0),
      lastUsedAt: Number(raw.lastUsedAt ?? ex?.lastUsedAt ?? 0),
      isCustom: Boolean(raw.isCustom ?? ex?.isCustom ?? false),
    };
    this.wordMap.set(word, entry);
    this.exactTrie.insert(word, entry);
    if (rebuildArray) this.entriesArray = Array.from(this.wordMap.values());
    this._clearCache();
    return entry;
  }

  deleteWord(rawWord) {
    const word = (rawWord || "").toLowerCase().trim();
    if (this.wordMap.has(word)) {
      const res = this.exactTrie.delete(word, word);
      this.wordMap.delete(word);
      this.entriesArray = Array.from(this.wordMap.values());
      this._clearCache();
      return res;
    }
    if (this.moreWordMap.has(word)) {
      const res = this.moreTrie.delete(word, word);
      this.moreWordMap.delete(word);
      this._clearCache();
      return res;
    }
    return { deleted: false, prunedNodes: 0 };
  }

  _recordBigram(p, nw, boost = 18) {
    if (!p || !nw) return;
    const m = this.bigrams.get(p) || new Map();
    m.set(nw, (m.get(nw) || 0) + boost);
    this.bigrams.set(p, m);
  }

  _recordTrigram(p2, p1, nw, boost = 24) {
    if (!p2 || !p1 || !nw) return;
    const ctx = `${p2} ${p1}`;
    const m = this.trigrams.get(ctx) || new Map();
    m.set(nw, (m.get(nw) || 0) + boost);
    this.trigrams.set(ctx, m);
  }

  learn({ prev2Word = "", prevWord = "", selectedWord = "", typedPrefix = "" } = {}) {
    const clean = (selectedWord || "").trim();
    const lower = clean.toLowerCase();
    const now = Date.now();
    if (!clean.includes(" ")) {
      const entry = this.wordMap.get(lower) || this.moreWordMap.get(lower);
      if (entry) {
        entry.userClicks += 1;
        entry.lastUsedAt = now;
        if (entry.fromMore) {
          this.addWord({ ...entry, fromMore: false });
        } else {
          this.exactTrie.updateFreq(lower, Math.max(entry.freq || 100, 7500 + entry.userClicks * 600));
        }
      } else if (isPureEnglishWord(lower)) {
        this.addWord({ word: lower, freq: 600, category: "custom", userClicks: 1, lastUsedAt: now, isCustom: true });
      }
    }
    const p1 = (prevWord || "").toLowerCase().trim();
    const p2 = (prev2Word || "").toLowerCase().trim();
    if (p1 && clean && /^[a-z][a-z'\s-]*$/i.test(clean)) {
      this._recordBigram(p1, lower, 65);
      if (p2) this._recordTrigram(p2, p1, lower, 75);
    }
    this._clearCache();
    const saved = Math.max(0, clean.length - (typedPrefix || "").length);
    this.telemetry.totalAccepts += 1;
    this.telemetry.totalCharsSaved += saved;
    return { word: lower, userClicks: this.wordMap.get(lower)?.userClicks || 1, charsSaved: saved };
  }

  observeSentence(text) {
    if (!text || !/\s$/.test(text)) return false;
    const tokens = text
      .trim()
      .split(/\s+/)
      .map((t) => t.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, "").toLowerCase())
      .filter((t) => /^[a-z]{1,24}(?:[-'][a-z]{1,4})?$/.test(t));
    if (!tokens.length) return false;

    const w = tokens[tokens.length - 1];
    const p1 = tokens[tokens.length - 2] || "";
    const p2 = tokens[tokens.length - 3] || "";

    if (w.length >= 3) {
      const entry = this.wordMap.get(w) || this.moreWordMap.get(w);
      if (entry) {
        entry.lastUsedAt = Date.now();
      } else if (isPureEnglishWord(w)) {
        this.addWord({ word: w, freq: 450, category: "custom", userClicks: 1, lastUsedAt: Date.now(), isCustom: true });
      }
    }
    if (p1 && w && p1 !== w) {
      this._recordBigram(p1, w, 55);
      this.learnedNgrams.bigrams.push([p1, w]);
      if (this.learnedNgrams.bigrams.length > 300) this.learnedNgrams.bigrams.shift();
    }
    if (p2 && p1 && w) {
      this._recordTrigram(p2, p1, w, 65);
      this.learnedNgrams.trigrams.push([`${p2} ${p1}`, w]);
      if (this.learnedNgrams.trigrams.length > 300) this.learnedNgrams.trigrams.shift();
    }
    this._clearCache();
    return true;
  }

  suggest(textBeforeCursor, { limit = 8, tone = "neutral", runBenchmark = true, enableFuzzy = true, includeMore = false } = {}) {
    const raw = textBeforeCursor || "";
    const cacheKey = `${raw}\0${limit}\0${tone}\0${enableFuzzy ? 1 : 0}\0${includeMore ? 1 : 0}`;
    if (!runBenchmark && this._cache.has(cacheKey)) {
      const hit = this._cache.get(cacheKey);
      this._cache.delete(cacheKey);
      this._cache.set(cacheKey, hit);
      if (hit.activeToken.length >= 1 || hit.suggestions.length > 0) this.telemetry.totalQueries += 1;
      return hit;
    }
    const trailingSpace = /\s$/.test(raw);
    const tokens = raw.trim().split(/\s+/).filter(Boolean);
    const activeToken = trailingSpace ? "" : tokens[tokens.length - 1] || "";
    const prevWordRaw = trailingSpace ? tokens[tokens.length - 1] || "" : tokens[tokens.length - 2] || "";
    const prev2WordRaw = trailingSpace ? tokens[tokens.length - 2] || "" : tokens[tokens.length - 3] || "";
    const prevWord = prevWordRaw.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
    const prev2Word = prev2WordRaw.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
    const cleanActive = activeToken.replace(/^[^a-zA-Z]+/, "").toLowerCase();

    const capitalizeFirst =
      (activeToken && /^[A-Z]/.test(activeToken)) ||
      (trailingSpace && isSentenceStart(raw, ""));

    const t0 = nowPerf();
    const cands = new Map();
    let trace = { prefix: cleanActive, path: ["root"], matchedDepth: 0, nodesVisited: 1, foundPrefix: false };
    const put = (c) => {
      const k = c.word.toLowerCase();
      if (!cands.has(k) || c.score > cands.get(k).score) cands.set(k, c);
    };

    for (const rule of TRIGGER_RULES) {
      if (rule.regex.test(raw) && this.profile[rule.field]) {
        const val = this.profile[rule.field];
        put({
          word: val, display: val, tier: "trigger", category: "profile", meta: rule.label, replaceToken: false, score: 99.5,
          breakdown: { baseScore: 99.5, clickScore: 0, recencyScore: 0, bigramScore: 0, contextMultiplier: 1, fuzzyPenalty: 0, reasons: [`Trigger: ${rule.label}`] },
        });
      }
    }

    const triKey = prev2Word && prevWord ? `${prev2Word} ${prevWord}` : "";
    const triMap = triKey ? this.trigrams.get(triKey) : null;
    const triLookup = new Map();
    if (triMap) {
      for (const [nw, cnt] of triMap.entries()) {
        if (!cleanActive || nw.toLowerCase().startsWith(cleanActive)) triLookup.set(nw.toLowerCase(), { raw: nw, cnt });
      }
    }

    const biMap = prevWord ? this.bigrams.get(prevWord) : null;
    const biLookup = new Map();
    if (biMap) {
      for (const [nw, cnt] of biMap.entries()) {
        if (!cleanActive || nw.startsWith(cleanActive)) biLookup.set(nw, cnt);
      }
    }

    if (trailingSpace) {
      if (triLookup.size) {
        for (const [, { raw: nw, cnt }] of Array.from(triLookup.entries()).sort((a, b) => b[1].cnt - a[1].cnt).slice(0, limit)) {
          const entry = this.wordMap.get(nw.toLowerCase()) || this.moreWordMap.get(nw.toLowerCase()) || { word: nw, freq: 1400, category: "general", tone: "neutral", userClicks: 0, lastUsedAt: 0 };
          const sc = scoreCandidate({ ...entry, word: nw }, { tier: "trigram", activeTone: tone, trigramBoost: cnt });
          put({
            word: nw,
            display: formatDisplayCase(nw, { capitalizeFirst }),
            tier: "bigram",
            meta: nw.includes(" ") ? "Phrase" : "Context",
            category: entry.category,
            replaceToken: false,
            score: sc.total + 6,
            breakdown: sc.breakdown,
            userClicks: entry.userClicks || 0,
          });
        }
      }

      if (biLookup.size) {
        for (const [nw, cnt] of Array.from(biLookup.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit * 2)) {
          if (cands.has(nw)) continue;
          const entry = this.wordMap.get(nw) || this.moreWordMap.get(nw) || { word: nw, freq: 1000, category: "general", tone: "neutral", userClicks: 0, lastUsedAt: 0 };
          const sc = scoreCandidate(entry, { tier: "bigram", activeTone: tone, bigramBoost: cnt });
          put({
            word: entry.word,
            display: formatDisplayCase(entry.word, { capitalizeFirst }),
            tier: "bigram",
            category: entry.category,
            replaceToken: false,
            score: sc.total + 2,
            breakdown: sc.breakdown,
            userClicks: entry.userClicks || 0,
          });
        }
      }

      if (tokens.length > 0 && cands.size < Math.min(limit, 4)) {
        const pool = TRAIL_FALLBACK[tone] || TRAIL_FALLBACK.neutral;
        for (let i = 0; i < pool.length && cands.size < Math.min(limit, 5); i++) {
          const fw = pool[i];
          if (fw === prevWord || cands.has(fw)) continue;
          const entry = this.wordMap.get(fw) || { word: fw, freq: 2200 - i * 80, category: "general", tone: "neutral", userClicks: 0, lastUsedAt: 0 };
          const sc = scoreCandidate(entry, { tier: "bigram", activeTone: tone, bigramBoost: Math.max(8, 28 - i * 3) });
          put({
            word: entry.word,
            display: formatDisplayCase(entry.word, { capitalizeFirst }),
            tier: "bigram",
            meta: "Flow",
            category: entry.category,
            replaceToken: false,
            score: sc.total,
            breakdown: sc.breakdown,
            userClicks: entry.userClicks || 0,
          });
        }
      }
    }

    let moreMatchedCount = 0;
    if (cleanActive.length >= 1) {
      // Exact or prefix English contractions (e.g., "cant" -> "can't", "im" -> "I'm")
      for (const [key, contracted] of Object.entries(CONTRACTIONS)) {
        if (key === cleanActive || (cleanActive.length >= 2 && key.startsWith(cleanActive))) {
          const exactMatch = key === cleanActive;
          const sc = scoreCandidate(
            { word: contracted, freq: exactMatch ? 9800 : 8900, category: "general", tone: "neutral", userClicks: 0, lastUsedAt: 0 },
            { tier: "exact", activeTone: tone, bigramBoost: biLookup.get(contracted.toLowerCase()) || 0 }
          );
          put({
            word: contracted,
            display: formatDisplayCase(contracted, { capitalizeFirst: capitalizeFirst && !contracted.startsWith("I") }),
            tier: "exact",
            meta: "Contraction",
            category: "general",
            replaceToken: true,
            score: sc.total + (exactMatch ? 4.5 : 0.8),
            breakdown: sc.breakdown,
            userClicks: 0,
          });
        }
      }

      const ex = this.exactTrie.searchPrefix(cleanActive, { maxCollect: 60, maxVisited: 450 });
      trace = { ...trace, ...ex.trace };
      for (const entry of ex.matches) {
        if (entry.word === cleanActive && cleanActive.length >= 2) continue;
        const triBoost = triLookup.get(entry.word)?.cnt || 0;
        const sc = scoreCandidate(entry, {
          tier: "exact",
          activeTone: tone,
          bigramBoost: biLookup.get(entry.word) || 0,
          trigramBoost: triBoost,
        });
        put({
          word: entry.word,
          display: formatDisplayCase(entry.word, { capitalizeFirst }),
          tier: "exact",
          category: entry.category,
          replaceToken: true,
          score: sc.total,
          breakdown: sc.breakdown,
          userClicks: entry.userClicks || 0,
        });
      }

      if (this.moreWordMap.size > 0 && cleanActive.length >= 2) {
        const shouldQueryMore = includeMore || cands.size < limit;
        if (shouldQueryMore) {
          const exMore = this.moreTrie.searchPrefix(cleanActive, { maxCollect: includeMore ? 50 : 20, maxVisited: 300 });
          trace.nodesVisited += exMore.trace.nodesVisited;
          moreMatchedCount = exMore.matches.length;
          for (const entry of exMore.matches) {
            if (entry.word === cleanActive || cands.has(entry.word)) continue;
            const sc = scoreCandidate(entry, {
              tier: "exact",
              activeTone: tone,
              bigramBoost: biLookup.get(entry.word) || 0,
              trigramBoost: triLookup.get(entry.word)?.cnt || 0,
              fromMore: true,
            });
            put({
              word: entry.word,
              display: formatDisplayCase(entry.word, { capitalizeFirst }),
              tier: "exact",
              fromMore: true,
              meta: "More DB",
              category: entry.category,
              replaceToken: true,
              score: sc.total,
              breakdown: sc.breakdown,
              userClicks: entry.userClicks || 0,
            });
          }
        }
      }

      if (enableFuzzy && cleanActive.length >= 2 && cands.size < limit) {
        for (const { entry, distance } of fastTypoCandidates(this.wordMap, this.moreWordMap, cleanActive)) {
          if (entry.word === cleanActive || cands.has(entry.word)) continue;
          const sc = scoreCandidate(entry, { tier: "fuzzy", editDistance: distance, activeTone: tone });
          put({
            word: entry.word,
            display: formatDisplayCase(entry.word, { capitalizeFirst }),
            tier: "fuzzy",
            editDistance: distance,
            category: entry.category,
            replaceToken: true,
            score: sc.total + 1.2,
            breakdown: sc.breakdown,
            userClicks: entry.userClicks || 0,
          });
        }
      }

      if (enableFuzzy && cands.size < Math.min(limit, 5) && cleanActive.length >= 3) {
        const fz = fuzzySearchTrie(this.exactTrie, cleanActive, { maxResults: 8, maxVisited: 900 });
        trace.nodesVisited += fz.nodesVisited;
        for (const { entry, distance } of fz.matches) {
          if (entry.word === cleanActive || cands.has(entry.word)) continue;
          const sc = scoreCandidate(entry, { tier: "fuzzy", editDistance: distance, activeTone: tone });
          put({
            word: entry.word,
            display: formatDisplayCase(entry.word, { capitalizeFirst }),
            tier: "fuzzy",
            editDistance: distance,
            category: entry.category,
            replaceToken: true,
            score: sc.total,
            breakdown: sc.breakdown,
            userClicks: entry.userClicks || 0,
          });
        }
      }
    }

    const sortedAll = Array.from(cands.values())
      .sort((a, b) => b.score - a.score || (a.tier === "exact" ? -1 : 0) - (b.tier === "exact" ? -1 : 0) || a.word.length - b.word.length || a.word.localeCompare(b.word));
    const suggestions = sortedAll.slice(0, limit);
    const hasMore = sortedAll.length > limit || (!includeMore && this.moreWordMap.size > 0 && cleanActive.length >= 2);

    const trieMs = Math.max(0.01, Number((nowPerf() - t0).toFixed(3)));
    let linearMs = 0;
    if (runBenchmark && cleanActive.length >= 1) {
      const l0 = nowPerf();
      linearPrefixScan(this.entriesArray, cleanActive, limit);
      linearMs = Math.max(0.01, Number((nowPerf() - l0).toFixed(3)));
    }

    const top = suggestions[0] || null;
    const tierUsed = top?.tier || "none";
    let ghostText = "";
    if (top) {
      if (!top.replaceToken) ghostText = top.display;
      else if (cleanActive && top.display.toLowerCase().startsWith(cleanActive)) ghostText = top.display.slice(cleanActive.length);
    }

    if (cleanActive.length >= 1 || suggestions.length > 0) {
      this.telemetry.totalQueries += 1;
      this.telemetry.trieMsHistory.push(trieMs);
      if (this.telemetry.trieMsHistory.length > 40) this.telemetry.trieMsHistory.shift();
      if (linearMs > 0) {
        this.telemetry.linearMsHistory.push(linearMs);
        if (this.telemetry.linearMsHistory.length > 40) this.telemetry.linearMsHistory.shift();
      }
    }

    const result = {
      suggestions, ghostText, tierUsed, activeToken: cleanActive, prevWord, prev2Word, trailingSpace, trace, hasMore,
      metrics: {
        trieMs, linearMs, speedup: linearMs > 0 ? Number((linearMs / trieMs).toFixed(1)) : 0,
        nodesVisited: trace.nodesVisited,
        dictionarySize: this.getTotalWordCount(),
        coreSize: this.wordMap.size,
        moreSize: this.moreWordMap.size,
      },
    };
    if (!runBenchmark) {
      if (this._cache.size >= 128) {
        const oldest = this._cache.keys().next().value;
        this._cache.delete(oldest);
      }
      this._cache.set(cacheKey, result);
    }
    return result;
  }

  getTelemetry() {
    const acceptanceRate = this.telemetry.totalQueries > 0 ? Number(((this.telemetry.totalAccepts / this.telemetry.totalQueries) * 100).toFixed(1)) : 0;
    return {
      ...this.telemetry,
      acceptanceRate,
      trieStats: this.exactTrie.getStats(),
      moreTrieStats: this.moreTrie.getStats(),
      coreWordCount: this.wordMap.size,
      moreWordCount: this.moreWordMap.size,
      totalWordCount: this.getTotalWordCount(),
      bigramCount: this.getBigramCount(),
      trigramCount: this.getTrigramCount(),
    };
  }

  exportUserState() {
    const learnedWords = Array.from(this.wordMap.values()).filter((e) => e.userClicks > 0 || e.isCustom);
    return {
      profile: this.profile,
      learnedWords,
      learnedNgrams: this.learnedNgrams,
      telemetry: { totalAccepts: this.telemetry.totalAccepts, totalCharsSaved: this.telemetry.totalCharsSaved },
    };
  }

  importUserState(st) {
    if (!st || typeof st !== "object") return;
    if (st.profile) this.setProfile(st.profile);
    if (Array.isArray(st.learnedWords)) {
      for (const e of st.learnedWords) {
        if (e && isPureEnglishWord(e.word)) this.addWord(e, { rebuildArray: false });
      }
      this.entriesArray = Array.from(this.wordMap.values());
    }
    if (st.learnedNgrams) {
      for (const [p1, w] of st.learnedNgrams.bigrams || []) this._recordBigram(p1, w, 10);
      for (const [ctx, w] of st.learnedNgrams.trigrams || []) {
        const [p2, p1] = ctx.split(" ");
        this._recordTrigram(p2, p1, w, 16);
      }
    }
    if (st.telemetry) {
      this.telemetry.totalAccepts = st.telemetry.totalAccepts || 0;
      this.telemetry.totalCharsSaved = st.telemetry.totalCharsSaved || 0;
    }
    this._clearCache();
  }
}

export { PrefixTrie };
