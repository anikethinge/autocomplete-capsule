import { AutocompleteEngine } from "./packages/engine/index.js";

const $ = (id) => document.getElementById(id);
const engine = new AutocompleteEngine();

let activeSuggestions = [];
let lastRes = null;
let ready = false;
let tabHeld = false;
let tabComboUsed = false;

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function hideCapsule() {
  const cap = $("demo-capsule");
  cap.hidden = true;
  cap.style.display = "none";
  cap.innerHTML = "";
  activeSuggestions = [];
}

function renderCapsule() {
  const inp = $("demo-input");
  const cap = $("demo-capsule");
  const text = inp.value;

  if (!ready || !text.trim()) {
    hideCapsule();
    return;
  }

  const pos = inp.selectionStart ?? text.length;
  const before = text.slice(0, pos);
  if (!before.trim()) {
    hideCapsule();
    return;
  }

  const res = engine.suggest(before, {
    limit: 5,
    tone: "neutral",
    enableFuzzy: true,
    runBenchmark: false,
  });

  if (!res.trailingSpace && res.activeToken.length < 2 && res.tierUsed !== "trigger") {
    hideCapsule();
    return;
  }

  if (!res.suggestions.length) {
    hideCapsule();
    return;
  }

  lastRes = res;
  activeSuggestions = res.suggestions.slice(0, 5);

  cap.innerHTML = activeSuggestions
    .map((item, idx) => {
      const badge = idx === 0 ? "Tab" : tabHeld ? `Tab+${idx + 1}` : `+${idx + 1}`;
      return `
        <button type="button" class="demo-chip ${idx === 0 ? "on" : ""}" data-idx="${idx}">
          <span>${esc(item.display)}</span>
          <span class="kbd">${badge}</span>
        </button>
      `;
    })
    .join("");

  cap.querySelectorAll(".demo-chip").forEach((btn) => {
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      acceptDemo(Number(btn.dataset.idx));
    });
  });

  cap.style.display = "inline-flex";
  cap.hidden = false;
}

function acceptDemo(idx) {
  const item = activeSuggestions[idx];
  const inp = $("demo-input");
  if (!item || !lastRes) return;

  const text = inp.value;
  const pos = inp.selectionStart ?? text.length;
  const before = text.slice(0, pos);
  const after = text.slice(pos);

  let nextBefore = before;
  if (item.replaceToken && lastRes.activeToken) {
    nextBefore = before.slice(0, before.length - lastRes.activeToken.length) + item.display + " ";
  } else {
    const space = before.length && !/\s$/.test(before) ? " " : "";
    nextBefore = before + space + item.display + " ";
  }

  inp.value = nextBefore + after;
  inp.setSelectionRange(nextBefore.length, nextBefore.length);
  inp.focus();

  engine.learn({
    prev2Word: lastRes.prev2Word,
    prevWord: lastRes.prevWord,
    selectedWord: item.word,
    typedPrefix: lastRes.activeToken,
  });
  renderCapsule();
}

async function bootPreview() {
  try {
    const [dictionary, bigrams, trigrams] = await Promise.all([
      fetch("./data/dictionary.json").then((r) => r.json()),
      fetch("./data/bigrams.json").then((r) => r.json()),
      fetch("./data/trigrams.json").then((r) => r.json()).catch(() => ({})),
    ]);
    engine.loadAll({ dictionary, bigrams, trigrams });
    ready = true;
    renderCapsule();

    setTimeout(() => {
      fetch("./data/more-dictionary.json")
        .then((r) => r.json())
        .then((more) => engine.loadMoreDictionary(more))
        .catch(() => {});
    }, 350);
  } catch {
    ready = false;
  }
}

$("demo-input").addEventListener("input", renderCapsule);

$("demo-input").addEventListener("keydown", (e) => {
  if (!activeSuggestions.length) return;

  if (e.key === "Tab" && !e.shiftKey) {
    e.preventDefault();
    if (!e.repeat) {
      tabHeld = true;
      tabComboUsed = false;
      renderCapsule();
    }
    return;
  }

  if (tabHeld && /^[2-5]$/.test(e.key)) {
    const idx = Number(e.key) - 1;
    if (activeSuggestions[idx]) {
      e.preventDefault();
      tabComboUsed = true;
      acceptDemo(idx);
    }
    return;
  }

  if (e.key === "Escape") {
    tabHeld = false;
    tabComboUsed = false;
    hideCapsule();
  } else if (e.key === "Enter") {
    tabHeld = false;
    tabComboUsed = false;
    $("demo-input").value = "";
    hideCapsule();
  }
});

$("demo-input").addEventListener("keyup", (e) => {
  if (e.key === "Tab" && tabHeld) {
    e.preventDefault();
    const shouldInsertFirst = !tabComboUsed;
    tabHeld = false;
    tabComboUsed = false;
    if (shouldInsertFirst && activeSuggestions[0]) {
      acceptDemo(0);
    } else {
      renderCapsule();
    }
  }
});

document.querySelectorAll(".sample-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const inp = $("demo-input");
    inp.value = btn.dataset.sample || "";
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
    renderCapsule();
  });
});

$("copy-ext-url").addEventListener("click", async () => {
  const url = "chrome://extensions";
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
  const label = $("copy-ext-label");
  label.textContent = "Copied ✓";
  setTimeout(() => {
    label.textContent = "Copy";
  }, 1600);
});

$("download-btn").addEventListener("click", () => {
  $("download-note").textContent = "Downloading omnicomplete-extension.zip — unzip and load in chrome://extensions.";
});

bootPreview();
