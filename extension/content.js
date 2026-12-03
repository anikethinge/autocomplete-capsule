(() => {
  if (window.__omnicompleteCapsuleLoaded) return;
  window.__omnicompleteCapsuleLoaded = true;

  const WORDS = [
    "algorithm", "algorithms", "application", "architecture", "authentication",
    "autocomplete", "because", "between", "browser", "building", "calendar",
    "capability", "component", "configuration", "connection", "context",
    "continue", "cursor", "database", "debugging", "deployment", "developer",
    "different", "document", "dynamic", "element", "environment", "example",
    "extension", "feature", "function", "generate", "global", "hackathon",
    "hello", "helpful", "history", "implementation", "important", "information",
    "input", "interface", "javascript", "keyboard", "latency", "learning",
    "local", "machine", "message", "model", "network", "project", "prompt",
    "query", "request", "response", "script", "search", "selection", "server",
    "session", "suggestion", "suggestions", "system", "terminal", "testing",
    "token", "typing", "update", "utility", "validation", "variable", "website"
  ];

  const BIGRAMS = {
    hello: ["there", "world", "can", "i"],
    my: ["name", "project", "code", "idea"],
    name: ["is", "was"],
    how: ["to", "do", "can", "is"],
    what: ["is", "are", "if", "about"],
    i: ["want", "need", "am", "can"],
    can: ["you", "we", "i", "help"],
    this: ["is", "will", "works", "should"]
  };

  let capsuleEl = null;
  let currentTarget = null;
  let suggestions = [];
  let activeIndex = 0;
  let activeToken = "";
  let prevWord = "";

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest("#omnicomplete-capsule-root")) return false;
    if (el.tagName === "TEXTAREA") return !el.readOnly && !el.disabled;
    if (el.tagName === "INPUT") {
      const type = (el.type || "text").toLowerCase();
      return !el.readOnly && !el.disabled && ["text", "search", "email", "url", "tel"].includes(type);
    }
    return Boolean(el.isContentEditable);
  }

  function ensureCapsule() {
    if (capsuleEl) return capsuleEl;
    const host = document.createElement("div");
    host.id = "omnicomplete-capsule-root";
    host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;";
    const shadow = host.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        .capsule {
          position: fixed;
          min-width: 185px;
          max-width: 270px;
          padding: 5px;
          border-radius: 16px;
          background: rgba(24, 26, 33, 0.94);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          border: 1px solid rgba(255, 255, 255, 0.16);
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
          display: none;
          flex-direction: column;
          gap: 2px;
          pointer-events: auto;
        }
        .row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 5px 10px;
          border-radius: 11px;
          color: #f3f4f6;
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
        }
        .row.active {
          background: #0a84ff;
          color: #ffffff;
          font-weight: 600;
        }
        .hint {
          font-size: 10px;
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.14);
          color: rgba(255, 255, 255, 0.85);
          flex-shrink: 0;
        }
        .row.active .hint {
          background: rgba(255, 255, 255, 0.25);
          color: #ffffff;
        }
      </style>
      <div class="capsule" id="box"></div>
    `;

    document.documentElement.appendChild(host);
    capsuleEl = shadow.getElementById("box");
    return capsuleEl;
  }

  function hideCapsule() {
    suggestions = [];
    activeIndex = 0;
    if (capsuleEl) {
      capsuleEl.style.display = "none";
      capsuleEl.innerHTML = "";
    }
  }

  function getBeforeCaretText(el) {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const pos = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
      return el.value.slice(0, pos).slice(-120);
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return (el.innerText || "").slice(-120);
    const range = sel.getRangeAt(0).cloneRange();
    range.collapse(true);
    const prefixRange = document.createRange();
    prefixRange.selectNodeContents(el);
    prefixRange.setEnd(range.startContainer, range.startOffset);
    return prefixRange.toString().slice(-120);
  }

  function getCaretAnchor(el) {
    const rect = el.getBoundingClientRect();
    if (el.isContentEditable) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0).cloneRange();
        r.collapse(true);
        const cr = r.getClientRects()[0] || r.getBoundingClientRect();
        if (cr && (cr.left > 0 || cr.top > 0)) {
          return { x: cr.left, y: cr.top };
        }
      }
    }
    const val = typeof el.value === "string" ? el.value : "";
    const pos = typeof el.selectionStart === "number" ? el.selectionStart : val.length;
    const lastLine = val.slice(0, pos).split("\n").pop() || "";
    const estX = Math.min(rect.right - 30, rect.left + 12 + lastLine.length * 7.5);
    return { x: Math.max(rect.left + 8, estX), y: rect.top + 14 };
  }

  function computeSuggestions(snippet) {
    const trailingSpace = /\s$/.test(snippet);
    const parts = snippet.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return { items: [], token: "", prev: "" };

    const prev = trailingSpace ? parts[parts.length - 1].toLowerCase() : (parts[parts.length - 2] || "").toLowerCase();
    const token = trailingSpace ? "" : parts[parts.length - 1].toLowerCase();

    let matches = [];
    if (trailingSpace && BIGRAMS[prev]) {
      matches = BIGRAMS[prev].map((w) => ({ word: w, display: w, replaceToken: false }));
    } else if (token) {
      matches = WORDS
        .filter((w) => w.startsWith(token) && w !== token)
        .slice(0, 4)
        .map((w) => ({ word: w, display: w, replaceToken: true }));
    }

    return { items: matches.slice(0, 4), token, prev };
  }

  function renderCapsule(el) {
    const box = ensureCapsule();
    if (!suggestions.length) return hideCapsule();

    box.innerHTML = suggestions
      .map(
        (item, idx) => `
        <div class="row ${idx === activeIndex ? "active" : ""}" data-idx="${idx}">
          <span>${item.display}</span>
          <span class="hint">${idx === 0 ? "Tab" : `#${idx + 1}`}</span>
        </div>
      `
      )
      .join("");

    box.querySelectorAll(".row").forEach((row) => {
      row.addEventListener("mousedown", (e) => {
        e.preventDefault();
        acceptSuggestion(Number(row.dataset.idx));
      });
    });

    const anchor = getCaretAnchor(el);
    box.style.display = "flex";
    box.style.left = `${Math.max(8, Math.min(window.innerWidth - 250, Math.round(anchor.x)))}px`;
    box.style.top = `${Math.max(8, Math.round(anchor.y - box.offsetHeight - 10))}px`;
  }

  function acceptSuggestion(idx = activeIndex) {
    const item = suggestions[idx];
    const el = currentTarget;
    if (!item || !el) return hideCapsule();

    const insertText = `${item.display} `;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const start = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
      const end = typeof el.selectionEnd === "number" ? el.selectionEnd : start;
      const delStart = item.replaceToken && activeToken ? Math.max(0, start - activeToken.length) : start;
      el.setRangeText(insertText, delStart, end, "end");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (el.isContentEditable) {
      el.focus();
      if (item.replaceToken && activeToken) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          for (let i = 0; i < activeToken.length; i++) {
            document.execCommand("delete", false);
          }
        }
      }
      document.execCommand("insertText", false, insertText);
    }

    hideCapsule();
  }

  function handleTrigger(el) {
    if (!isEditable(el)) return hideCapsule();
    currentTarget = el;
    const snippet = getBeforeCaretText(el);
    if (!snippet.trim()) return hideCapsule();

    const result = computeSuggestions(snippet);
    suggestions = result.items;
    activeIndex = 0;
    activeToken = result.token;
    prevWord = result.prev;
    renderCapsule(el);
  }

  document.addEventListener("input", (e) => handleTrigger(e.target), true);
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("#omnicomplete-capsule-root")) return;
    if (isEditable(e.target)) handleTrigger(e.target);
    else hideCapsule();
  }, true);

  document.addEventListener("keydown", (e) => {
    if (!suggestions.length || capsuleEl?.style.display !== "flex") return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % suggestions.length;
      if (currentTarget) renderCapsule(currentTarget);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + suggestions.length) % suggestions.length;
      if (currentTarget) renderCapsule(currentTarget);
    } else if (e.key === "Tab") {
      e.preventDefault();
      acceptSuggestion(activeIndex);
    } else if (e.key === "Escape") {
      hideCapsule();
    }
  }, true);
})();
