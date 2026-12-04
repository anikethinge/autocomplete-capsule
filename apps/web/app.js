import { AutocompleteEngine } from "../../packages/engine/index.js";

const STORAGE_KEY = "omnicomplete_en_state_v2";
const $ = (id) => document.getElementById(id);
const engine = new AutocompleteEngine();

let currentView = "studio";
let currentTone = "neutral";
let activeSuggestions = [];
let activeIndex = 0;
let lastRes = null;
let includeMore = false;
let mutedToken = "";
let tabHeld = false;
let tabComboUsed = false;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hi = (word, pre) =>
  pre && word.toLowerCase().startsWith(pre.toLowerCase())
    ? `<mark>${esc(word.slice(0, pre.length))}</mark>${esc(word.slice(pre.length))}`
    : esc(word);

async function init() {
  try {
    const [dictionary, moreDictionary, bigrams, trigrams] = await Promise.all([
      fetch("../../data/dictionary.json").then((r) => r.json()),
      fetch("../../data/more-dictionary.json").then((r) => r.json()).catch(() => []),
      fetch("../../data/bigrams.json").then((r) => r.json()),
      fetch("../../data/trigrams.json").then((r) => r.json()).catch(() => ({})),
    ]);
    const info = engine.loadAll({ dictionary, moreDictionary, bigrams, trigrams });

    let restored = false;
    try {
      const r = await fetch("/v1/state");
      if (r.ok) {
        const st = await r.json();
        if (st && (st.profile || st.learnedWords)) {
          engine.importUserState(st);
          restored = true;
        }
      }
    } catch {}
    if (!restored) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) engine.importUserState(JSON.parse(raw));
      } catch {}
    }

    fillProfile();
    refreshStats();
    $("engine-status").textContent = `${info.totalWordCount.toLocaleString()} English words`;
    $("engine-status").classList.remove("loading");
  } catch (err) {
    console.error(err);
    $("engine-status").textContent = "Load failed";
  }
}

function saveState() {
  const json = JSON.stringify(engine.exportUserState());
  try { localStorage.setItem(STORAGE_KEY, json); } catch {}
  fetch("/v1/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: json }).catch(() => {});
}

function fillProfile() {
  const p = engine.profile;
  $("prof-name").value = p.name || "";
  $("prof-email").value = p.email || "";
  $("prof-phone").value = p.phone || "";
  $("prof-college").value = p.college || "";
  $("prof-github").value = p.github || "";
  $("prof-city").value = p.city || "";
}

function refreshStats() {
  const t = engine.getTelemetry();
  $("dict-size-badge").textContent = `${t.totalWordCount.toLocaleString()} words`;
  $("stat-core").textContent = t.coreWordCount.toLocaleString();
  $("stat-more").textContent = t.moreWordCount.toLocaleString();
  $("stat-nodes").textContent = t.trieStats.nodeCount.toLocaleString();
  $("stat-bigrams").textContent = t.bigramCount.toLocaleString();
  $("stat-trigrams").textContent = (t.trigramCount || 0).toLocaleString();
  $("compression-badge").textContent = `${t.trieStats.compressionPct}% compressed`;
  $("chars-saved").textContent = `${t.totalCharsSaved} keystrokes saved`;
  $("accept-rate").textContent = `${t.acceptanceRate}% acceptance`;
}

const getOpts = (moreOverride = includeMore) => ({
  limit: moreOverride ? 10 : 4,
  tone: currentTone,
  enableFuzzy: $("fuzzy-toggle").value === "on",
  includeMore: moreOverride,
  runBenchmark: true,
});

/** Hide the floating composer capsule and clear stale chips. */
function hidePill() {
  const pill = $("floating-pill");
  pill.hidden = true;
  pill.style.display = "none";
  pill.className = "floating-pill";
  pill.innerHTML = "";
}

function renderComposerCapsule(res) {
  const pill = $("floating-pill");
  if (!res.suggestions.length || !$("composer-input").value.trim()) {
    hidePill();
    return;
  }

  pill.className = `floating-pill ${includeMore ? "shelf" : "bar"}`;
  if (!includeMore) {
    const chips = res.suggestions.slice(0, 4).map((it, i) => {
      const badge = i === activeIndex ? "Tab" : i < 9 ? `+${i + 1}` : "";
      return `
        <li class="bar-chip ${i === activeIndex ? "on" : ""}" data-idx="${i}" role="option">
          <span>${hi(it.display, it.replaceToken ? res.activeToken : "")}</span>
          ${badge ? `<span class="kbd-mini">${badge}</span>` : ""}
        </li>
      `;
    }).join("");

    pill.innerHTML = `
      <ul class="bar-list" id="floating-suggestions" role="listbox">${chips}</ul>
      ${res.hasMore ? `<span class="bar-sep"></span><button id="composer-more-btn" type="button" class="mini-pill-btn">+ More</button>` : ""}
    `;
  } else {
    const rows = res.suggestions.map((it, i) => {
      const subs = [it.fromMore ? "More DB" : it.meta, it.userClicks > 0 ? `★ ${it.userClicks}×` : null].filter(Boolean);
      const badge = i === activeIndex ? "Tab" : i < 9 ? `Tab+${i + 1}` : "";
      return `
        <li class="suggestion-item" role="option" data-idx="${i}" aria-selected="${i === activeIndex}">
          <div class="suggestion-main">
            <span class="suggestion-word">${hi(it.display, it.replaceToken ? res.activeToken : "")}</span>
            ${subs.length ? `<span class="suggestion-sub">${esc(subs.join(" · "))}</span>` : ""}
          </div>
          <div class="suggestion-right">
            ${badge ? `<span class="score-pill">${badge}</span>` : ""}
            <span class="tier-tag tier-${it.tier}">${esc(it.tier)}</span>
          </div>
        </li>
      `;
    }).join("");

    pill.innerHTML = `
      <ul class="suggestion-list" id="floating-suggestions" role="listbox">${rows}</ul>
      <div class="shelf-ftr">
        <button id="composer-more-btn" type="button" class="mini-pill-btn">Less</button>
        <span>Tab / Tab+2..9 · Esc mute</span>
      </div>
    `;
  }

  pill.querySelectorAll("[data-idx]").forEach((el) => {
    const idx = Number(el.dataset.idx);
    el.addEventListener("mouseenter", () => {
      if (includeMore) {
        activeIndex = idx;
        syncActive(pill.querySelector("#floating-suggestions"));
      }
      inspectScore(activeSuggestions[idx]);
    });
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      accept(idx, "composer");
    });
  });

  const moreBtn = $("composer-more-btn");
  if (moreBtn) {
    moreBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      includeMore = !includeMore;
      runComposer({ force: true });
    });
  }

  if (activeSuggestions[0]) inspectScore(activeSuggestions[0]);
  pill.style.display = "";
  pill.hidden = false;
  positionPill($("composer-input"), $("composer-input").selectionStart ?? $("composer-input").value.length);
}

function runComposer({ force = false } = {}) {
  const ta = $("composer-input");
  const text = ta.value;
  const pos = ta.selectionStart ?? text.length;
  const before = text.slice(0, pos);
  const after = text.slice(pos);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  $("word-count").textContent = `${words} words`;
  $("char-count").textContent = `${text.length} chars`;

  if (!text.trim() || !before.trim()) {
    hidePill();
    $("ghost-backdrop").innerHTML = "";
    activeSuggestions = [];
    mutedToken = "";
    return;
  }

  if (/\s$/.test(before) && !force) engine.observeSentence(before);

  const res = engine.suggest(before, getOpts());
  const minChars = Number($("calm-select").value || 2);
  if (!force && !res.trailingSpace && res.activeToken.length < minChars && res.tierUsed !== "trigger") {
    hidePill();
    $("ghost-backdrop").innerHTML = "";
    activeSuggestions = [];
    updateProof(res);
    return;
  }

  if (!force && mutedToken && res.activeToken === mutedToken) {
    hidePill();
    $("ghost-backdrop").innerHTML = "";
    return;
  }
  if (res.activeToken !== mutedToken) mutedToken = "";

  lastRes = res;
  activeSuggestions = res.suggestions;
  activeIndex = 0;

  if (res.ghostText && (after.length === 0 || /^[\s.,!?]/.test(after))) {
    $("ghost-backdrop").innerHTML = `${esc(before)}<span class="ghost-suffix">${esc(res.ghostText)}</span>${esc(after)}`;
    $("ghost-backdrop").scrollTop = ta.scrollTop;
  } else {
    $("ghost-backdrop").innerHTML = "";
  }

  updateProof(res);
  renderComposerCapsule(res);
}

function runSearch({ force = false } = {}) {
  const inp = $("search-input");
  const val = inp.value;
  if (!val.trim()) {
    $("search-suggestions").hidden = true;
    activeSuggestions = [];
    return;
  }
  const res = engine.suggest(val, getOpts());
  lastRes = res;
  activeSuggestions = res.suggestions;
  activeIndex = 0;
  updateProof(res);

  const ul = $("search-suggestions");
  if (!res.suggestions.length) {
    ul.innerHTML = `<li class="suggestion-item"><span class="muted">No matches for "${esc(val)}"</span></li>`;
    ul.hidden = false;
    return;
  }
  ul.innerHTML = res.suggestions.map((it, i) => {
    const subs = [it.fromMore ? "More DB" : it.meta, it.userClicks > 0 ? `★ ${it.userClicks}× learned` : null].filter(Boolean);
    return `<li class="suggestion-item" role="option" data-idx="${i}" aria-selected="${i === activeIndex}">
      <div class="suggestion-main">
        <span class="suggestion-word">${hi(it.display, it.replaceToken ? res.activeToken : "")}</span>
        ${subs.length ? `<span class="suggestion-sub">${esc(subs.join(" · "))}</span>` : ""}
      </div>
      <div class="suggestion-right">
        <span class="tier-tag tier-${it.tier}">${esc(it.tier)}</span>
        <span class="score-pill">${it.score}</span>
      </div>
    </li>`;
  }).join("");

  ul.querySelectorAll(".suggestion-item").forEach((li) => {
    const idx = Number(li.dataset.idx);
    li.addEventListener("mouseenter", () => {
      activeIndex = idx;
      syncActive(ul);
      inspectScore(res.suggestions[idx]);
    });
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      accept(idx, "search");
    });
  });
  ul.hidden = false;
}

function syncActive(ul) {
  if (!ul) return;
  ul.querySelectorAll("[data-idx]").forEach((el, i) => {
    el.setAttribute("aria-selected", i === activeIndex);
    el.classList.toggle("on", i === activeIndex);
  });
}

function accept(idx, src) {
  const item = activeSuggestions[idx];
  if (!item || !lastRes) return;
  const el = src === "composer" ? $("composer-input") : $("search-input");
  const text = el.value;
  const pos = el.selectionStart ?? text.length;
  const before = text.slice(0, pos);
  const after = text.slice(pos);

  let nextBefore = before;
  if (item.replaceToken && lastRes.activeToken) {
    nextBefore = before.slice(0, before.length - lastRes.activeToken.length) + item.display + " ";
  } else {
    nextBefore = before + (before.length && !/\s$/.test(before) ? " " : "") + item.display + " ";
  }
  el.value = nextBefore + after;
  el.setSelectionRange(nextBefore.length, nextBefore.length);
  el.focus();

  includeMore = false;
  mutedToken = "";
  engine.learn({ prev2Word: lastRes.prev2Word, prevWord: lastRes.prevWord, selectedWord: item.word, typedPrefix: lastRes.activeToken });
  saveState();
  refreshStats();
  if (src === "composer") runComposer();
  else {
    $("search-suggestions").hidden = true;
    inspectScore(item);
  }
}

function positionPill(ta, pos) {
  const m = document.createElement("div");
  const st = getComputedStyle(ta);
  m.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;word-wrap:break-word;top:0;left:-9999px;font:${st.font};line-height:${st.lineHeight};padding:${st.padding};width:${st.width};box-sizing:${st.boxSizing};`;
  m.textContent = ta.value.slice(0, pos);
  const sp = document.createElement("span");
  sp.textContent = "\u200b";
  m.appendChild(sp);
  document.body.appendChild(m);
  const cx = sp.offsetLeft;
  const cy = sp.offsetTop - ta.scrollTop;
  document.body.removeChild(m);

  const stageW = $("composer-stage").clientWidth;
  const pill = $("floating-pill");
  const pw = pill.offsetWidth || 260;
  const ph = pill.offsetHeight || 40;
  pill.style.left = `${Math.max(8, Math.min(cx, stageW - pw - 8))}px`;
  pill.style.top = `${cy > ph + 16 ? Math.max(8, cy - ph - 8) : cy + 32}px`;
}

function updateProof({ metrics, trace, tierUsed }) {
  $("metric-trie-ms").textContent = `${metrics.trieMs.toFixed(2)} ms`;
  $("metric-linear-ms").textContent = metrics.linearMs > 0 ? `${metrics.linearMs.toFixed(2)} ms` : "—";
  $("metric-speedup").textContent = metrics.speedup > 0 ? `${metrics.speedup}×` : "Instant";
  $("metric-nodes").textContent = String(metrics.nodesVisited);
  $("active-tier-badge").textContent = tierUsed.toUpperCase();
  $("active-tier-badge").className = `badge tier-tag tier-${tierUsed}`;
  $("trie-path-chain").innerHTML = (trace.path || ["root"])
    .map((ch, i) => `${i ? '<span class="muted">→</span>' : ""}<span class="path-node ${i ? "" : "root"}">${esc(ch)}</span>`)
    .join("");
  $("stat-branches").textContent = trace.branchChildren?.length ? trace.branchChildren.join(", ") : "terminal";
  drawChart();
  refreshStats();
}

function inspectScore(it) {
  if (!it?.breakdown) return;
  const b = it.breakdown;
  $("score-inspector").innerHTML = `
    <div class="score-header"><strong>"${esc(it.display)}"</strong><span class="tier-tag tier-${it.tier}">Score: ${it.score}</span></div>
    <div class="score-bars">
      <div>Base Freq: <strong>+${b.baseScore}</strong></div><div>Clicks: <strong>+${b.clickScore}</strong></div>
      <div>Recency: <strong>+${b.recencyScore}</strong></div><div>Phrase/Bigram: <strong>+${b.bigramScore || 0}</strong></div>
      <div>Tone Mult: <strong>×${b.contextMultiplier}</strong></div><div>Penalty: <strong>−${b.fuzzyPenalty}</strong></div>
    </div>
    <div class="reason-list">${(b.reasons || []).map((r) => `<span class="reason-chip">${esc(r)}</span>`).join("")}</div>`;
}

function drawChart() {
  const c = $("latency-chart");
  const ctx = c.getContext("2d");
  const w = c.width;
  const h = c.height;
  ctx.clearRect(0, 0, w, h);
  const tA = engine.telemetry.trieMsHistory;
  const lA = engine.telemetry.linearMsHistory;
  if (tA.length < 2) return;
  const max = Math.max(1, ...tA, ...lA) * 1.15;
  const line = (arr, col) => {
    if (arr.length < 2) return;
    ctx.beginPath();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    arr.forEach((v, i) => {
      const x = (i / (arr.length - 1)) * (w - 16) + 8;
      const y = h - 10 - (v / max) * (h - 20);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  };
  line(lA, "#f59e0b");
  line(tA, "#10b981");
}

function onKey(e, src) {
  if (e.ctrlKey && e.code === "Space") {
    e.preventDefault();
    includeMore = !includeMore;
    src === "composer" ? runComposer({ force: true }) : runSearch({ force: true });
    return;
  }
  if (e.key === "Enter" && !e.shiftKey && src === "composer") {
    tabHeld = false;
    tabComboUsed = false;
    hidePill();
    $("ghost-backdrop").innerHTML = "";
    activeSuggestions = [];
    return;
  }
  if (!activeSuggestions.length) return;
  const ul = src === "composer" ? $("floating-suggestions") : $("search-suggestions");

  if (e.key === "Tab" && !e.shiftKey) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) {
      tabHeld = true;
      tabComboUsed = false;
    }
    return;
  }

  if (tabHeld) {
    const m = (e.code || "").match(/^(?:Digit|Numpad)([1-9])$/) || (/^[1-9]$/.test(e.key) ? [null, e.key] : null);
    if (m) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const idx = Number(m[1]) - 1;
      tabComboUsed = true;
      tabHeld = false;
      if (activeSuggestions[idx]) accept(idx, src);
      return;
    }
  }

  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (src === "composer" && !includeMore && lastRes?.hasMore) {
      includeMore = true;
      runComposer({ force: true });
      return;
    }
    activeIndex = (activeIndex + 1) % activeSuggestions.length;
    syncActive(ul);
    inspectScore(activeSuggestions[activeIndex]);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (src === "composer" && includeMore && activeIndex === 0) {
      includeMore = false;
      runComposer({ force: true });
      return;
    }
    activeIndex = (activeIndex - 1 + activeSuggestions.length) % activeSuggestions.length;
    syncActive(ul);
    inspectScore(activeSuggestions[activeIndex]);
  } else if (e.key === "Escape") {
    tabHeld = false;
    tabComboUsed = false;
    mutedToken = lastRes?.activeToken || "";
    hidePill();
    $("ghost-backdrop").innerHTML = "";
    $("search-suggestions").hidden = true;
  }
}

function onKeyUp(e, src) {
  if (e.key === "Tab" && tabHeld) {
    e.preventDefault();
    e.stopImmediatePropagation();
    const shouldAccept = !tabComboUsed && activeSuggestions.length > 0;
    tabHeld = false;
    tabComboUsed = false;
    if (shouldAccept) accept(activeIndex, src);
  }
}

function blockHeldDigit(e) {
  if (tabHeld && activeSuggestions.length > 0 && /^[1-9]$/.test(e.data || "")) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}

function setView(v) {
  currentView = v;
  $("nav-studio-btn").classList.toggle("active", v === "studio");
  $("nav-dict-btn").classList.toggle("active", v === "dict");
  $("nav-lab-btn").classList.toggle("active", v === "lab");
  $("view-studio").hidden = v !== "studio";
  $("view-dict").hidden = v !== "dict";
  $("view-lab").hidden = v !== "lab";
  if (v === "lab") drawChart();
}

$("nav-studio-btn").addEventListener("click", () => setView("studio"));
$("nav-dict-btn").addEventListener("click", () => setView("dict"));
$("nav-lab-btn").addEventListener("click", () => setView("lab"));

$("tone-seg").querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentTone = btn.dataset.tone;
    $("tone-seg").querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    currentView === "dict" ? runSearch() : runComposer();
  });
});

$("composer-input").addEventListener("input", () => { includeMore = false; runComposer(); });
$("composer-input").addEventListener("beforeinput", blockHeldDigit);
$("composer-input").addEventListener("scroll", () => ($("ghost-backdrop").scrollTop = $("composer-input").scrollTop));
$("composer-input").addEventListener("keydown", (e) => onKey(e, "composer"));
$("composer-input").addEventListener("keyup", (e) => {
  onKeyUp(e, "composer");
  if ((e.key === "Backspace" || e.key === "Delete") && !$("composer-input").value.trim()) {
    runComposer();
  }
});

$("search-input").addEventListener("input", () => { includeMore = false; runSearch(); });
$("search-input").addEventListener("beforeinput", blockHeldDigit);
$("search-input").addEventListener("keydown", (e) => onKey(e, "search"));
$("search-input").addEventListener("keyup", (e) => onKeyUp(e, "search"));
$("search-more-btn").addEventListener("click", () => {
  includeMore = !includeMore;
  $("search-more-btn").textContent = includeMore ? "Top 4" : "+ More";
  runSearch({ force: true });
});
$("clear-search-btn").addEventListener("click", () => {
  $("search-input").value = "";
  $("search-suggestions").hidden = true;
  $("search-input").focus();
});

$("theme-toggle").addEventListener("click", () => {
  document.documentElement.setAttribute(
    "data-theme",
    document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"
  );
});

[$("fuzzy-toggle"), $("calm-select")].forEach((s) =>
  s.addEventListener("change", () => (currentView === "dict" ? runSearch() : runComposer()))
);

document.querySelectorAll(".chip-btn").forEach((b) =>
  b.addEventListener("click", () => {
    if (currentView !== "studio") setView("studio");
    const s = b.dataset.demo || "";
    const el = $("composer-input");
    el.value = s;
    el.focus();
    el.setSelectionRange(s.length, s.length);
    includeMore = false;
    runComposer({ force: true });
  })
);

$("copy-doc-btn").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("composer-input").value);
  $("copy-doc-btn").textContent = "Copied!";
  setTimeout(() => ($("copy-doc-btn").textContent = "Copy"), 1200);
});
$("export-md-btn").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([$("composer-input").value], { type: "text/markdown" }));
  a.download = "omnicomplete-english.md";
  a.click();
});
$("clear-doc-btn").addEventListener("click", () => {
  $("composer-input").value = "";
  $("ghost-backdrop").innerHTML = "";
  hidePill();
  activeSuggestions = [];
  mutedToken = "";
  $("composer-input").focus();
});

$("profile-form").addEventListener("submit", (e) => {
  e.preventDefault();
  engine.setProfile({
    name: $("prof-name").value.trim(),
    email: $("prof-email").value.trim(),
    phone: $("prof-phone").value.trim(),
    college: $("prof-college").value.trim(),
    github: $("prof-github").value.trim(),
    city: $("prof-city").value.trim(),
  });
  saveState();
  $("profile-save-msg").textContent = "Saved! Type 'my name is ' to test.";
});

$("add-word-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const word = $("new-word-text").value.trim();
  const cat = $("new-word-cat").value;
  const tone = cat === "business" ? "formal" : cat === "academic" ? "academic" : cat === "tech" ? "tech" : "neutral";
  const entry = engine.addWord({
    word,
    freq: Number($("new-word-freq").value) || 9000,
    category: cat,
    tone,
    isCustom: true,
  });
  if (!entry) {
    $("add-word-msg").textContent = "Enter a valid pure-English word (letters/hyphen only).";
    return;
  }
  saveState();
  refreshStats();
  $("add-word-msg").textContent = `Added "${entry.word}" to live Trie!`;
  $("new-word-text").value = "";
});

$("delete-word-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const w = $("del-word-text").value.trim();
  const r = engine.deleteWord(w);
  saveState();
  refreshStats();
  $("del-word-msg").textContent = r.deleted ? `Deleted "${w}" (pruned ${r.prunedNodes} nodes).` : `"${w}" not found.`;
  $("del-word-text").value = "";
});

$("reset-learning-btn").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  fetch("/v1/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).finally(() => location.reload());
});

init();
