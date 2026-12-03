import { AutocompleteEngine } from "../../packages/engine/index.js";

const STORAGE_KEY = "omnicomplete_en_state_v1";
const $ = (id) => document.getElementById(id);
const engine = new AutocompleteEngine();
let mode = "composer", activeSuggestions = [], activeIndex = 0, lastRes = null;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hi = (word, pre) => pre && word.toLowerCase().startsWith(pre.toLowerCase()) ? `<mark>${esc(word.slice(0, pre.length))}</mark>${esc(word.slice(pre.length))}` : esc(word);

async function init() {
  try {
    const [dictionary, bigrams] = await Promise.all([
      fetch("../../data/dictionary.json").then((r) => r.json()),
      fetch("../../data/bigrams.json").then((r) => r.json()),
    ]);
    const info = engine.loadAll({ dictionary, bigrams });

    let restored = false;
    try {
      const r = await fetch("/v1/state");
      if (r.ok) {
        const st = await r.json();
        if (st && (st.profile || st.learnedWords)) { engine.importUserState(st); restored = true; }
      }
    } catch {}
    if (!restored) {
      try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) engine.importUserState(JSON.parse(raw)); } catch {}
    }

    fillProfile();
    refreshStats();
    $("engine-status").textContent = `Ready · ${info.wordCount.toLocaleString()} English words (${info.loadMs} ms)`;
    $("engine-status").classList.remove("loading");
  } catch (err) {
    console.error(err);
    $("engine-status").textContent = "Failed to load dictionary";
  }
}

function saveState() {
  const json = JSON.stringify(engine.exportUserState());
  try { localStorage.setItem(STORAGE_KEY, json); } catch {}
  fetch("/v1/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: json }).catch(() => {});
}

function fillProfile() {
  const p = engine.profile;
  $("prof-name").value = p.name || ""; $("prof-email").value = p.email || "";
  $("prof-phone").value = p.phone || ""; $("prof-college").value = p.college || "";
  $("prof-github").value = p.github || ""; $("prof-city").value = p.city || "";
}

function refreshStats() {
  const t = engine.getTelemetry();
  $("dict-size-badge").textContent = `${engine.wordMap.size.toLocaleString()} words`;
  $("stat-nodes").textContent = t.trieStats.nodeCount.toLocaleString();
  $("stat-chars").textContent = t.trieStats.totalRawChars.toLocaleString();
  $("stat-bigrams").textContent = t.bigramCount.toLocaleString();
  $("compression-badge").textContent = `${t.trieStats.compressionPct}% compressed`;
  $("chars-saved").textContent = `${t.totalCharsSaved} keystrokes saved`;
  $("accept-rate").textContent = `${t.acceptanceRate}% acceptance`;
}

const getOpts = () => ({
  limit: 8,
  tone: $("tone-select").value,
  enableFuzzy: $("fuzzy-toggle").value === "on",
  runBenchmark: true,
});

function runComposer() {
  const ta = $("composer-input"), text = ta.value, pos = ta.selectionStart ?? text.length;
  const before = text.slice(0, pos), after = text.slice(pos);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  $("word-count").textContent = `${words} words`; $("char-count").textContent = `${text.length} chars`;
  if (!before.trim()) { $("floating-pill").hidden = true; $("ghost-backdrop").innerHTML = ""; activeSuggestions = []; return; }

  const res = engine.suggest(before, getOpts());
  lastRes = res; activeSuggestions = res.suggestions; activeIndex = 0;

  if (res.ghostText && (after.length === 0 || /^[\s.,!?]/.test(after))) {
    $("ghost-backdrop").innerHTML = `${esc(before)}<span class="ghost-suffix">${esc(res.ghostText)}</span>${esc(after)}`;
    $("ghost-backdrop").scrollTop = ta.scrollTop;
  } else $("ghost-backdrop").innerHTML = "";

  updateProof(res);
  if (!res.suggestions.length) { $("floating-pill").hidden = true; return; }

  renderList($("floating-suggestions"), res.suggestions, res.activeToken, "composer");
  $("floating-tier-badge").textContent = res.tierUsed.toUpperCase();
  $("floating-tier-badge").className = `tier-tag tier-${res.tierUsed}`;
  positionPill(ta, pos);
  $("floating-pill").hidden = false;
}

function runSearch() {
  const inp = $("search-input"), val = inp.value;
  if (!val.trim()) { $("search-suggestions").hidden = true; inp.setAttribute("aria-expanded", "false"); activeSuggestions = []; return; }
  const res = engine.suggest(val, getOpts());
  lastRes = res; activeSuggestions = res.suggestions; activeIndex = 0;
  updateProof(res);
  if (!res.suggestions.length) {
    $("search-suggestions").innerHTML = `<li class="suggestion-item"><span class="muted">No matches for "${esc(val)}"</span></li>`;
    $("search-suggestions").hidden = false;
    return;
  }
  renderList($("search-suggestions"), res.suggestions, res.activeToken, "search");
  $("search-suggestions").hidden = false;
  inp.setAttribute("aria-expanded", "true");
}

function renderList(ul, items, token, src) {
  ul.innerHTML = items.map((it, i) => {
    const subs = [it.meta, it.userClicks > 0 ? `★ ${it.userClicks}× learned` : null].filter(Boolean);
    return `<li class="suggestion-item" role="option" data-idx="${i}" aria-selected="${i === activeIndex}">
      <div class="suggestion-main">
        <span class="suggestion-word">${hi(it.display, it.replaceToken ? token : "")}</span>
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
    li.addEventListener("mouseenter", () => { activeIndex = idx; syncActive(ul); inspectScore(items[idx]); });
    li.addEventListener("mousedown", (e) => { e.preventDefault(); accept(idx, src); });
  });
  if (items[0]) inspectScore(items[0]);
}

function syncActive(ul) { ul.querySelectorAll(".suggestion-item").forEach((li, i) => li.setAttribute("aria-selected", i === activeIndex)); }

function accept(idx, src) {
  const item = activeSuggestions[idx];
  if (!item || !lastRes) return;
  const el = src === "composer" ? $("composer-input") : $("search-input");
  const text = el.value, pos = el.selectionStart ?? text.length;
  const before = text.slice(0, pos), after = text.slice(pos);

  let nextBefore = before;
  if (item.replaceToken && lastRes.activeToken) {
    nextBefore = before.slice(0, before.length - lastRes.activeToken.length) + item.display + " ";
  } else {
    nextBefore = before + (before.length && !/\s$/.test(before) ? " " : "") + item.display + " ";
  }
  el.value = nextBefore + after;
  el.setSelectionRange(nextBefore.length, nextBefore.length);
  el.focus();

  engine.learn({ prevWord: lastRes.prevWord, selectedWord: item.word, typedPrefix: lastRes.activeToken });
  saveState();
  refreshStats();
  if (src === "composer") runComposer();
  else { $("search-suggestions").hidden = true; $("search-input").setAttribute("aria-expanded", "false"); inspectScore(item); }
}

function positionPill(ta, pos) {
  const m = document.createElement("div"), st = getComputedStyle(ta);
  m.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;word-wrap:break-word;top:0;left:-9999px;font:${st.font};line-height:${st.lineHeight};padding:${st.padding};width:${st.width};box-sizing:${st.boxSizing};`;
  m.textContent = ta.value.slice(0, pos);
  const sp = document.createElement("span"); sp.textContent = "\u200b"; m.appendChild(sp);
  document.body.appendChild(m);
  const cx = sp.offsetLeft, cy = sp.offsetTop - ta.scrollTop;
  document.body.removeChild(m);

  const stageW = $("composer-stage").clientWidth;
  $("floating-pill").style.left = `${Math.max(8, Math.min(cx, stageW - Math.min(340, stageW - 16) - 8))}px`;
  $("floating-pill").style.top = `${cy > 180 ? Math.max(8, cy - 200) : cy + 30}px`;
}

function updateProof({ metrics, trace, tierUsed }) {
  $("metric-trie-ms").textContent = `${metrics.trieMs.toFixed(2)} ms`;
  $("metric-linear-ms").textContent = metrics.linearMs > 0 ? `${metrics.linearMs.toFixed(2)} ms` : "—";
  $("metric-speedup").textContent = metrics.speedup > 0 ? `${metrics.speedup}×` : "Instant";
  $("metric-nodes").textContent = String(metrics.nodesVisited);
  $("active-tier-badge").textContent = tierUsed.toUpperCase();
  $("active-tier-badge").className = `badge tier-tag tier-${tierUsed}`;
  $("trie-path-chain").innerHTML = (trace.path || ["root"]).map((ch, i) => `${i ? '<span class="muted">→</span>' : ""}<span class="path-node ${i ? "" : "root"}">${esc(ch)}</span>`).join("");
  $("stat-branches").textContent = trace.branchChildren?.length ? trace.branchChildren.join(", ") : "terminal";
  drawChart(); refreshStats();
}

function inspectScore(it) {
  if (!it?.breakdown) return;
  const b = it.breakdown;
  $("score-inspector").innerHTML = `
    <div class="score-header"><strong>"${esc(it.display)}"</strong><span class="tier-tag tier-${it.tier}">Score: ${it.score}</span></div>
    <div class="score-bars">
      <div>Base Freq: <strong>+${b.baseScore}</strong></div><div>Clicks: <strong>+${b.clickScore}</strong></div>
      <div>Recency: <strong>+${b.recencyScore}</strong></div><div>Bigram: <strong>+${b.bigramScore || 0}</strong></div>
      <div>Tone Mult: <strong>×${b.contextMultiplier}</strong></div><div>Penalty: <strong>−${b.fuzzyPenalty}</strong></div>
    </div>
    <div class="reason-list">${(b.reasons || []).map((r) => `<span class="reason-chip">${esc(r)}</span>`).join("")}</div>`;
}

function drawChart() {
  const c = $("latency-chart"), ctx = c.getContext("2d"), w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  const tA = engine.telemetry.trieMsHistory, lA = engine.telemetry.linearMsHistory;
  if (tA.length < 2) return;
  const max = Math.max(1, ...tA, ...lA) * 1.15;
  const line = (arr, col) => {
    if (arr.length < 2) return;
    ctx.beginPath(); ctx.strokeStyle = col; ctx.lineWidth = 2.2;
    arr.forEach((v, i) => {
      const x = (i / (arr.length - 1)) * (w - 16) + 8, y = h - 10 - (v / max) * (h - 20);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  };
  line(lA, "#f59e0b"); line(tA, "#10b981");
}

function onKey(e, src) {
  if (!activeSuggestions.length) return;
  const ul = src === "composer" ? $("floating-suggestions") : $("search-suggestions");
  if (e.key === "ArrowDown") { e.preventDefault(); activeIndex = (activeIndex + 1) % activeSuggestions.length; syncActive(ul); inspectScore(activeSuggestions[activeIndex]); }
  else if (e.key === "ArrowUp") { e.preventDefault(); activeIndex = (activeIndex - 1 + activeSuggestions.length) % activeSuggestions.length; syncActive(ul); inspectScore(activeSuggestions[activeIndex]); }
  else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && (src === "search" || !$("floating-pill").hidden))) { e.preventDefault(); accept(activeIndex, src); }
  else if (e.key === "Escape") { $("floating-pill").hidden = true; $("ghost-backdrop").innerHTML = ""; $("search-suggestions").hidden = true; }
}

$("composer-input").addEventListener("input", runComposer);
$("composer-input").addEventListener("click", runComposer);
$("composer-input").addEventListener("scroll", () => ($("ghost-backdrop").scrollTop = $("composer-input").scrollTop));
$("composer-input").addEventListener("keydown", (e) => onKey(e, "composer"));
$("search-input").addEventListener("input", runSearch);
$("search-input").addEventListener("keydown", (e) => onKey(e, "search"));
$("clear-search-btn").addEventListener("click", () => { $("search-input").value = ""; $("search-suggestions").hidden = true; $("search-input").focus(); });

$("mode-composer-btn").addEventListener("click", () => { mode = "composer"; $("mode-composer-btn").classList.add("active"); $("mode-search-btn").classList.remove("active"); $("composer-panel").hidden = false; $("search-panel").hidden = true; });
$("mode-search-btn").addEventListener("click", () => { mode = "search"; $("mode-search-btn").classList.add("active"); $("mode-composer-btn").classList.remove("active"); $("composer-panel").hidden = true; $("search-panel").hidden = false; $("search-input").focus(); });
$("theme-toggle").addEventListener("click", () => document.documentElement.setAttribute("data-theme", document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"));
[$("tone-select"), $("fuzzy-toggle")].forEach((s) => s.addEventListener("change", () => (mode === "composer" ? runComposer() : runSearch())));

document.querySelectorAll(".chip-btn").forEach((b) => b.addEventListener("click", () => {
  const s = b.dataset.demo || "", el = mode === "composer" ? $("composer-input") : $("search-input");
  el.value = s; el.focus(); el.setSelectionRange(s.length, s.length);
  mode === "composer" ? runComposer() : runSearch();
}));

$("copy-doc-btn").addEventListener("click", async () => { await navigator.clipboard.writeText($("composer-input").value); $("copy-doc-btn").textContent = "Copied!"; setTimeout(() => ($("copy-doc-btn").textContent = "Copy Text"), 1200); });
$("export-md-btn").addEventListener("click", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([$("composer-input").value], { type: "text/markdown" })); a.download = "omnicomplete-doc.md"; a.click(); });
$("clear-doc-btn").addEventListener("click", () => { $("composer-input").value = ""; $("ghost-backdrop").innerHTML = ""; $("floating-pill").hidden = true; $("composer-input").focus(); });

document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".tab-btn").forEach((x) => x.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach((c) => (c.hidden = true));
  b.classList.add("active"); $(b.dataset.tab).hidden = false;
}));

$("profile-form").addEventListener("submit", (e) => {
  e.preventDefault();
  engine.setProfile({ name: $("prof-name").value.trim(), email: $("prof-email").value.trim(), phone: $("prof-phone").value.trim(), college: $("prof-college").value.trim(), github: $("prof-github").value.trim(), city: $("prof-city").value.trim() });
  saveState(); $("profile-save-msg").textContent = "Saved! Type 'Hello, my name is ' to test.";
});

$("add-word-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const entry = engine.addWord({ word: $("new-word-text").value.trim(), freq: Number($("new-word-freq").value) || 9000, category: $("new-word-cat").value, isCustom: true });
  saveState(); refreshStats(); $("add-word-msg").textContent = `Inserted "${entry.word}" into live Trie!`; $("new-word-text").value = "";
});

$("delete-word-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const w = $("del-word-text").value.trim(), r = engine.deleteWord(w);
  saveState(); refreshStats();
  $("del-word-msg").textContent = r.deleted ? `Deleted "${w}" (pruned ${r.prunedNodes} dead nodes).` : `"${w}" not found.`;
  $("del-word-text").value = "";
});

$("reset-learning-btn").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  fetch("/v1/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).finally(() => location.reload());
});

init();


  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || !("value" in el)) return;
    const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 400, top: 400 };
    fetch("/v1/hud/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: el.value, x: Math.round(r.left + 20), y: Math.round(r.top) })
    }).catch(() => {});
  }, true);
  

(() => {
  if (window.__omniHudBound) return;
  window.__omniHudBound = true;

  function pushHud(el) {
    if (!el) return;
    const text = typeof el.value === "string" ? el.value : (el.innerText || "");
    const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 400, top: 400, width: 300 };
    const caretPos = typeof el.selectionStart === "number" ? el.selectionStart : text.length;
    const currentLine = text.slice(0, caretPos).split("\n").pop() || "";
    const lineIdx = Math.max(0, text.slice(0, caretPos).split("\n").length - 1);
    const x = Math.round(rect.left + 14 + Math.min(currentLine.length * 7.5, Math.max(40, (rect.width || 300) - 40)));
    const y = Math.round(rect.top + 18 + lineIdx * 20);

    fetch("/v1/hud/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, x, y })
    }).catch(() => {});
  }

  document.addEventListener("input", (e) => pushHud(e.target), true);
  document.addEventListener("keyup", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Backspace"].includes(e.key)) {
      pushHud(e.target);
    }
  }, true);
})();
