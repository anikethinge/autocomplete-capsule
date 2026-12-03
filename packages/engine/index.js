import { PrefixTrie, fuzzySearchTrie } from "./trie.js";

export const DEFAULT_PROFILE = {
  name: "Aniket Hinge",
  email: "aniket@example.com",
  phone: "+91 98765 43210",
  college: "Polaris School of Technology, Bengaluru",
  github: "https://github.com/anikethinge",
  city: "Bengaluru",
};

const TRIGGER_RULES = [
  { regex: /(?:hello,?\s*)?(?:my\s+name\s+is|i\s+am|i'm)\s*$/i, field: "name", label: "Personal Name" },
  { regex: /(?:my\s+email(?:\s+id|\s+address)?\s+is|email\s+me\s+at|reach\s+me\s+at)\s*$/i, field: "email", label: "Email Address" },
  { regex: /(?:my\s+(?:phone|number|mobile)\s+is|call\s+me\s+at)\s*$/i, field: "phone", label: "Phone Number" },
  { regex: /(?:my\s+college\s+is|i\s+study\s+at|student\s+at)\s*$/i, field: "college", label: "College / Org" },
  { regex: /(?:my\s+github(?:\s+is)?|github\.com\/)\s*$/i, field: "github", label: "GitHub URL" },
  { regex: /(?:i\s+live\s+in|based\s+in)\s*$/i, field: "city", label: "Current City" },
  { regex: /(?:best\s+regards,|warm\s+regards,|sincerely,)\s*$/i, field: "name", label: "Sign-Off" },
];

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

function scoreCandidate(entry, { tier = "exact", editDistance = 0, activeTone = "neutral", bigramBoost = 0, nowMs = Date.now() } = {}) {
  const baseScore = Math.log2(1 + Math.max(1, entry.freq || 100));
  const clicks = Math.max(0, entry.userClicks || 0);
  const clickScore = clicks > 0 ? 3.4 * Math.log2(1 + clicks * 2) : 0;
  const hoursAgo = entry.lastUsedAt > 0 ? Math.max(0, (nowMs - entry.lastUsedAt) / 3600000) : Infinity;
  const recencyScore = Number.isFinite(hoursAgo) ? 2.6 * Math.exp(-0.08 * hoursAgo) : 0;
  const bigramScore = bigramBoost > 0 ? Math.log2(1 + bigramBoost) * (tier === "bigram" ? 3.5 : 1.15) : 0;

  let ctx = 1.0;
  const reasons = [];
  if (clicks > 0) reasons.push(`Learned (${clicks}×)`);
  if (activeTone === "formal" && entry.tone === "formal") { ctx *= 1.3; reasons.push("Formal tone 1.30×"); }
  else if (activeTone === "tech" && entry.category === "tech") { ctx *= 1.3; reasons.push("Developer tone 1.30×"); }
  if (bigramScore > 0) reasons.push(`Bigram +${bigramScore.toFixed(1)}`);

  let penalty = 0;
  if (tier === "fuzzy") {
    penalty = 3.2 * Math.max(1, editDistance);
    reasons.push(`Typo recovery d=${editDistance} (−${penalty.toFixed(1)})`);
  } else if (tier === "exact") {
    reasons.push("Exact prefix match");
  }

  const total = Number(Math.max(0.1, (baseScore + clickScore + recencyScore + bigramScore) * ctx - penalty).toFixed(2));
  return {
    total,
    breakdown: {
      baseScore: Number(baseScore.toFixed(2)),
      clickScore: Number(clickScore.toFixed(2)),
      recencyScore: Number(recencyScore.toFixed(2)),
      bigramScore: Number(bigramScore.toFixed(2)),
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
    this.bigrams = new Map();
    this.profile = { ...DEFAULT_PROFILE, ...profile };
    this.wordMap = new Map();
    this.entriesArray = [];
    this.telemetry = {
      totalQueries: 0, totalAccepts: 0, totalCharsSaved: 0,
      trieMsHistory: [], linearMsHistory: [],
    };
  }

  setProfile(updates) {
    this.profile = { ...this.profile, ...updates };
  }

  loadAll({ dictionary = [], bigrams = {} } = {}) {
    const t0 = nowPerf();
    for (const raw of dictionary) this.addWord(raw, { rebuildArray: false });
    this.entriesArray = Array.from(this.wordMap.values());
    for (const [prev, pairs] of Object.entries(bigrams || {})) {
      const m = this.bigrams.get(prev.toLowerCase()) || new Map();
      for (const [next, count] of pairs) m.set(next.toLowerCase(), (m.get(next.toLowerCase()) || 0) + count);
      this.bigrams.set(prev.toLowerCase(), m);
    }
    const loadMs = Number((nowPerf() - t0).toFixed(2));
    return { wordCount: this.wordMap.size, bigramCount: this.getBigramCount(), loadMs, trieStats: this.exactTrie.getStats() };
  }

  getBigramCount() {
    let n = 0;
    for (const m of this.bigrams.values()) n += m.size;
    return n;
  }

  addWord(raw, { rebuildArray = true } = {}) {
    if (!raw || !raw.word) return null;
    const word = String(raw.word).toLowerCase().trim();
    if (!word) return null;
    const ex = this.wordMap.get(word);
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
    return entry;
  }

  deleteWord(rawWord) {
    const word = (rawWord || "").toLowerCase().trim();
    if (!this.wordMap.has(word)) return { deleted: false, prunedNodes: 0 };
    const res = this.exactTrie.delete(word, word);
    this.wordMap.delete(word);
    this.entriesArray = Array.from(this.wordMap.values());
    return res;
  }

  learn({ prevWord = "", selectedWord = "", typedPrefix = "" } = {}) {
    const clean = (selectedWord || "").trim();
    const lower = clean.toLowerCase();
    const now = Date.now();
    const entry = this.wordMap.get(lower);
    if (entry) {
      entry.userClicks += 1;
      entry.lastUsedAt = now;
    } else if (clean && !clean.includes(" ") && clean.length >= 2) {
      this.addWord({ word: lower, freq: 600, category: "custom", userClicks: 1, lastUsedAt: now, isCustom: true });
    }
    if (prevWord && lower && !lower.includes(" ")) {
      const p = prevWord.toLowerCase();
      const m = this.bigrams.get(p) || new Map();
      m.set(lower, (m.get(lower) || 0) + 18);
      this.bigrams.set(p, m);
    }
    const saved = Math.max(0, clean.length - (typedPrefix || "").length);
    this.telemetry.totalAccepts += 1;
    this.telemetry.totalCharsSaved += saved;
    return { word: lower, userClicks: this.wordMap.get(lower)?.userClicks || 1, charsSaved: saved };
  }

  suggest(textBeforeCursor, { limit = 8, tone = "neutral", runBenchmark = true, enableFuzzy = true } = {}) {
    const raw = textBeforeCursor || "";
    const trailingSpace = /\s$/.test(raw);
    const tokens = raw.trim().split(/\s+/).filter(Boolean);
    const activeToken = trailingSpace ? "" : tokens[tokens.length - 1] || "";
    const prevWordRaw = trailingSpace ? tokens[tokens.length - 1] || "" : tokens[tokens.length - 2] || "";
    const prevWord = prevWordRaw.replace(/[^a-zA-Z']/g, "").toLowerCase();
    const cleanActive = activeToken.replace(/^[^a-zA-Z]+/, "").toLowerCase();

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

    const biMap = prevWord ? this.bigrams.get(prevWord) : null;
    const biLookup = new Map();
    if (biMap) {
      for (const [nw, cnt] of biMap.entries()) {
        if (!cleanActive || nw.startsWith(cleanActive)) biLookup.set(nw, cnt);
      }
    }

    if (trailingSpace && biLookup.size) {
      for (const [nw, cnt] of Array.from(biLookup.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit)) {
        const entry = this.wordMap.get(nw) || { word: nw, freq: 1000, category: "general", tone: "neutral", userClicks: 0, lastUsedAt: 0 };
        const sc = scoreCandidate(entry, { tier: "bigram", activeTone: tone, bigramBoost: cnt });
        put({
          word: entry.word, display: entry.word, tier: "bigram", category: entry.category,
          replaceToken: false, score: sc.total + 2, breakdown: sc.breakdown, userClicks: entry.userClicks || 0,
        });
      }
    }

    if (cleanActive.length >= 1) {
      const ex = this.exactTrie.searchPrefix(cleanActive, { maxCollect: 80 });
      trace = { ...trace, ...ex.trace };
      for (const entry of ex.matches) {
        const sc = scoreCandidate(entry, { tier: "exact", activeTone: tone, bigramBoost: biLookup.get(entry.word) || 0 });
        put({
          word: entry.word, display: entry.word, tier: "exact", category: entry.category,
          replaceToken: true, score: sc.total, breakdown: sc.breakdown, userClicks: entry.userClicks || 0,
        });
      }

      if (enableFuzzy && cands.size < Math.min(limit, 5) && cleanActive.length >= 3) {
        const fz = fuzzySearchTrie(this.exactTrie, cleanActive, { maxResults: 10 });
        trace.nodesVisited += fz.nodesVisited;
        for (const { entry, distance } of fz.matches) {
          if (cands.has(entry.word)) continue;
          const sc = scoreCandidate(entry, { tier: "fuzzy", editDistance: distance, activeTone: tone });
          put({
            word: entry.word, display: entry.word, tier: "fuzzy", editDistance: distance, category: entry.category,
            replaceToken: true, score: sc.total, breakdown: sc.breakdown, userClicks: entry.userClicks || 0,
          });
        }
      }
    }

    const suggestions = Array.from(cands.values())
      .sort((a, b) => b.score - a.score || (a.tier === "exact" ? -1 : 0) - (b.tier === "exact" ? -1 : 0) || a.word.length - b.word.length || a.word.localeCompare(b.word))
      .slice(0, limit);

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

    return {
      suggestions, ghostText, tierUsed, activeToken: cleanActive, prevWord, trailingSpace, trace,
      metrics: { trieMs, linearMs, speedup: linearMs > 0 ? Number((linearMs / trieMs).toFixed(1)) : 0, nodesVisited: trace.nodesVisited, dictionarySize: this.wordMap.size },
    };
  }

  getTelemetry() {
    const acceptanceRate = this.telemetry.totalQueries > 0 ? Number(((this.telemetry.totalAccepts / this.telemetry.totalQueries) * 100).toFixed(1)) : 0;
    return { ...this.telemetry, acceptanceRate, trieStats: this.exactTrie.getStats(), bigramCount: this.getBigramCount() };
  }

  exportUserState() {
    const learnedWords = Array.from(this.wordMap.values()).filter((e) => e.userClicks > 0 || e.isCustom);
    return { profile: this.profile, learnedWords, telemetry: { totalAccepts: this.telemetry.totalAccepts, totalCharsSaved: this.telemetry.totalCharsSaved } };
  }

  importUserState(st) {
    if (!st || typeof st !== "object") return;
    if (st.profile) this.setProfile(st.profile);
    if (Array.isArray(st.learnedWords)) {
      for (const e of st.learnedWords) this.addWord(e, { rebuildArray: false });
      this.entriesArray = Array.from(this.wordMap.values());
    }
    if (st.telemetry) {
      this.telemetry.totalAccepts = st.telemetry.totalAccepts || 0;
      this.telemetry.totalCharsSaved = st.telemetry.totalCharsSaved || 0;
    }
  }
}

export { PrefixTrie };
