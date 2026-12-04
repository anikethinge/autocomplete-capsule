(() => {
  if (typeof window.__omniCleanup === "function") {
    try { window.__omniCleanup(); } catch {}
  }

  const ac = new AbortController();
  const sig = { capture: true, signal: ac.signal };

  let activeEl = null;
  let items = [];
  let activeIdx = 0;
  let lastRes = null;
  let timer = null;
  let requestSeq = 0;
  let expandedMore = false;
  let mutedToken = "";
  let themePref = "auto";
  let tabHeld = false;
  let tabComboUsed = false;
  let isInserting = false;
  let justSubmittedUntil = 0;
  let emptyObserver = null;
  let emptyWatchTimer = null;
  let pendingSuggest = false;
  let queuedTabDigit = -1;

  const oldHost = document.getElementById("omnicomplete-capsule-host");
  if (oldHost) oldHost.remove();

  const host = document.createElement("div");
  host.id = "omnicomplete-capsule-host";
  host.style.cssText = "position:fixed;z-index:2147483647;top:0;left:0;width:0;height:0;pointer-events:none;";
  document.documentElement.appendChild(host);

  const sh = host.attachShadow({ mode: "open" });
  sh.innerHTML = `
    <style>
      .cap {
        --bg: rgba(20, 23, 33, 0.94);
        --border: rgba(255, 255, 255, 0.14);
        --text: #eef2ff;
        --muted: #94a3b8;
        --chip-bg: rgba(255, 255, 255, 0.06);
        --chip-hover: rgba(255, 255, 255, 0.13);
        --active-bg: #2563eb;
        --active-text: #ffffff;
        --mark: #93c5fd;
        --badge-bg: rgba(255, 255, 255, 0.14);
        --shadow: 0 12px 32px rgba(0, 0, 0, 0.36), 0 2px 6px rgba(0, 0, 0, 0.2);

        position: fixed;
        pointer-events: auto;
        background: var(--bg);
        backdrop-filter: blur(20px) saturate(160%);
        -webkit-backdrop-filter: blur(20px) saturate(160%);
        color: var(--text);
        border: 1px solid var(--border);
        box-shadow: var(--shadow);
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        font-size: 13px;
        line-height: 1.25;
        animation: omniIn 100ms cubic-bezier(0.16, 1, 0.3, 1);
        user-select: none;
      }
      .cap.light {
        --bg: rgba(255, 255, 255, 0.95);
        --border: rgba(15, 23, 42, 0.12);
        --text: #0f172a;
        --muted: #64748b;
        --chip-bg: rgba(15, 23, 42, 0.045);
        --chip-hover: rgba(15, 23, 42, 0.09);
        --active-bg: #2563eb;
        --active-text: #ffffff;
        --mark: #2563eb;
        --badge-bg: rgba(15, 23, 42, 0.08);
        --shadow: 0 12px 30px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06);
      }
      .cap.tab-held {
        border-color: rgba(59, 130, 246, 0.75);
        box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.28), var(--shadow);
      }
      .cap[hidden] { display: none !important; }

      @keyframes omniIn {
        from { opacity: 0; transform: translateY(3px) scale(0.985); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      /* Slim Horizontal Quick-Bar (default) */
      .cap.bar {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px;
        border-radius: 999px;
        max-width: min(620px, calc(100vw - 16px));
      }
      .bar-list {
        display: flex;
        align-items: center;
        gap: 3px;
        list-style: none;
        margin: 0;
        padding: 0;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .bar-list::-webkit-scrollbar { display: none; }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 10px;
        border-radius: 999px;
        cursor: pointer;
        background: var(--chip-bg);
        color: var(--text);
        font-weight: 500;
        white-space: nowrap;
        transition: background 80ms ease;
      }
      .chip:hover { background: var(--chip-hover); }
      .chip.on {
        background: var(--active-bg);
        color: var(--active-text);
        font-weight: 600;
      }
      .chip mark, .row mark {
        background: transparent;
        color: var(--mark);
        font-weight: 700;
      }
      .chip.on mark, .row.on mark, .row:hover mark {
        color: #ffffff;
        text-decoration: underline;
      }
      .kbd {
        font-size: 10px;
        font-weight: 700;
        padding: 1px 5px;
        border-radius: 999px;
        background: var(--badge-bg);
        color: var(--muted);
      }
      .chip.on .kbd, .row.on .kbd {
        background: rgba(255, 255, 255, 0.24);
        color: #ffffff;
      }
      .bar-sep {
        width: 1px;
        height: 16px;
        background: var(--border);
        margin: 0 2px;
        flex-shrink: 0;
      }
      .mini-btn {
        border: none;
        background: transparent;
        color: var(--muted);
        border-radius: 999px;
        padding: 4px 8px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 3px;
      }
      .mini-btn:hover {
        background: var(--chip-hover);
        color: var(--text);
      }

      /* Expanded Vertical Shelf (+ More) */
      .cap.shelf {
        display: flex;
        flex-direction: column;
        min-width: 245px;
        max-width: 335px;
        padding: 5px;
        border-radius: 14px;
      }
      .shelf-list {
        list-style: none;
        margin: 0;
        padding: 0;
        max-height: 270px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 6px 10px;
        border-radius: 9px;
        cursor: pointer;
        color: var(--text);
      }
      .row:hover { background: var(--chip-hover); }
      .row.on {
        background: var(--active-bg);
        color: var(--active-text);
        font-weight: 600;
      }
      .word-wrap {
        display: flex;
        align-items: baseline;
        gap: 6px;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .tag {
        font-size: 10px;
        color: var(--muted);
        font-weight: 600;
      }
      .row.on .tag { color: rgba(255, 255, 255, 0.85); }
      .shelf-ftr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-top: 4px;
        padding: 4px 6px 2px;
        border-top: 1px solid var(--border);
        font-size: 11px;
        color: var(--muted);
      }
    </style>
    <div id="cap" class="cap bar" hidden></div>
  `;

  const cap = sh.getElementById("cap");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function safeSend(msg, cb) {
    try {
      if (!chrome?.runtime?.id) {
        hide(true);
        return;
      }
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) {
          if (cb) cb(null);
          return;
        }
        if (cb) cb(res);
      });
    } catch {
      hide(true);
    }
  }

  const onRuntimeMsg = (msg, _sender, sendResponse) => {
    if (msg?.type === "OMNI_PING") {
      sendResponse({ ok: true, host: location.hostname });
    }
  };
  chrome.runtime?.onMessage?.addListener(onRuntimeMsg);

  function isBoxEmptyOrGone(el) {
    if (!el || !el.isConnected) return true;
    if (el.classList && el.classList.contains("ql-blank")) return true;
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      return !(el.value || "").replace(/[\u200b\u00a0\s]/g, "");
    }
    const full = (el.innerText ?? el.textContent ?? "").replace(/[\u200b\u00a0\s]/g, "");
    if (!full) return true;
    const before = getTextBeforeCaret(el).replace(/[\u200b\u00a0\s]/g, "");
    return !before;
  }

  function stopEmptyObserver() {
    if (emptyObserver) {
      emptyObserver.disconnect();
      emptyObserver = null;
    }
    if (emptyWatchTimer) {
      clearInterval(emptyWatchTimer);
      emptyWatchTimer = null;
    }
  }

  function watchEmpty(el) {
    stopEmptyObserver();
    if (!el || !el.isConnected) return;
    if (el.isContentEditable) {
      emptyObserver = new MutationObserver(() => {
        if (isInserting || cap.hidden) return;
        if (isBoxEmptyOrGone(el)) hide(true);
      });
      emptyObserver.observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class"],
      });
    }
    emptyWatchTimer = setInterval(() => {
      if (cap.hidden) {
        stopEmptyObserver();
        return;
      }
      if (!isInserting && isBoxEmptyOrGone(el)) {
        hide(true);
      }
    }, 100);
  }

  window.__omniCleanup = () => {
    clearTimeout(timer);
    stopEmptyObserver();
    requestSeq += 1;
    ac.abort();
    try { chrome.runtime?.onMessage?.removeListener(onRuntimeMsg); } catch {}
    host.remove();
  };

  function detectIsLight(el) {
    if (themePref === "light") return true;
    if (themePref === "dark") return false;
    const targets = [el, document.body, document.documentElement].filter(Boolean);
    for (const node of targets) {
      try {
        const bg = getComputedStyle(node).backgroundColor;
        const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
        if (m) {
          const alpha = m[4] === undefined ? 1 : Number(m[4]);
          if (alpha > 0.25) {
            const lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
            return lum > 0.58;
          }
        }
      } catch {}
    }
    return !window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
  }

  function highlightPrefix(word, prefix) {
    if (!prefix || !word.toLowerCase().startsWith(prefix.toLowerCase())) return esc(word);
    return `<mark>${esc(word.slice(0, prefix.length))}</mark>${esc(word.slice(prefix.length))}`;
  }

  function resolveEditable(rawTarget) {
    if (!rawTarget) return null;
    const node = rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
    if (!node || node.nodeType !== 1) return null;
    if (node.closest && node.closest("#omnicomplete-capsule-host")) return null;
    if (node.tagName === "TEXTAREA" || node.tagName === "INPUT") return node;
    if (node.isContentEditable) {
      return (
        node.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], .ql-editor') ||
        node
      );
    }
    return null;
  }

  function isCodeOrSearchNative(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.closest(".monaco-editor, .cm-editor, .CodeMirror, .ace_editor, pre, code")) return true;
    if (el.hasAttribute("list")) return true;

    const isSearchEngine = /(?:^|\.)(?:google|youtube|bing|duckduckgo|amazon)\./i.test(location.hostname);
    if (isSearchEngine && el.tagName === "INPUT" && el.getAttribute("aria-expanded") === "true") {
      return true;
    }
    if (el.tagName === "INPUT") {
      const type = (el.type || "text").toLowerCase();
      if (!["text", "search", "email", "url"].includes(type)) return true;
    }
    return false;
  }

  function isSensitive(el) {
    const sig = `${el.name || ""} ${el.id || ""} ${el.autocomplete || ""} ${el.placeholder || ""}`.toLowerCase();
    return /pass|pwd|otp|cvv|card|pin|ssn|secret|token|2fa|authcode/.test(sig);
  }

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.readOnly || el.disabled) return false;
    if (isSensitive(el) || isCodeOrSearchNative(el)) return false;
    return el.tagName === "TEXTAREA" || el.tagName === "INPUT" || Boolean(el.isContentEditable);
  }

  function hide(resetMute = false) {
    clearTimeout(timer);
    stopEmptyObserver();
    requestSeq += 1;
    pendingSuggest = false;
    queuedTabDigit = -1;
    tabHeld = false;
    tabComboUsed = false;
    cap.hidden = true;
    cap.style.display = "none";
    cap.className = "cap";
    cap.innerHTML = "";
    items = [];
    activeIdx = 0;
    expandedMore = false;
    if (resetMute) mutedToken = "";
  }

  function getTextBeforeCaret(el) {
    if (el.isContentEditable) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return (el.innerText || "").replace(/\u200b/g, "").slice(-160);
      try {
        const r = sel.getRangeAt(0).cloneRange();
        r.collapse(true);
        const prefix = document.createRange();
        prefix.selectNodeContents(el);
        prefix.setEnd(r.startContainer, r.startOffset);
        const frag = prefix.cloneContents();
        frag.querySelectorAll("p, div, li, br, h1, h2, h3").forEach((b) => {
          b.prepend(document.createTextNode("\n"));
        });
        return (frag.textContent || "").replace(/\u200b/g, "").slice(-160);
      } catch {
        return (el.innerText || "").replace(/\u200b/g, "").slice(-160);
      }
    }
    const p = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
    return el.value.slice(Math.max(0, p - 160), p).replace(/\u200b/g, "");
  }

  function getCaretRect(el) {
    if (el.isContentEditable) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0).cloneRange();
        r.collapse(true);
        const cr = r.getClientRects()[0] || r.getBoundingClientRect();
        if (cr && (cr.left > 0 || cr.top > 0)) {
          return { left: cr.left, top: cr.top, bottom: cr.bottom || cr.top + 20 };
        }
      }
      const r = el.getBoundingClientRect();
      return { left: r.left + 12, top: r.top + 12, bottom: r.top + 32 };
    }

    const rect = el.getBoundingClientRect();
    const pos = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
    const style = getComputedStyle(el);
    const mirror = document.createElement("div");
    const isInput = el.tagName === "INPUT";
    mirror.style.cssText = [
      "position:fixed",
      "visibility:hidden",
      "pointer-events:none",
      `top:${rect.top}px`,
      `left:${rect.left}px`,
      `width:${rect.width}px`,
      `height:${rect.height}px`,
      `padding:${style.padding}`,
      `border:${style.border}`,
      `box-sizing:${style.boxSizing}`,
      `font:${style.font}`,
      `letter-spacing:${style.letterSpacing}`,
      `line-height:${style.lineHeight}`,
      `white-space:${isInput ? "pre" : "pre-wrap"}`,
      "word-wrap:break-word",
      "overflow:hidden",
    ].join(";");
    mirror.textContent = el.value.slice(0, pos);
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    const mRect = marker.getBoundingClientRect();
    const scrollX = el.scrollLeft || 0;
    const scrollY = el.scrollTop || 0;
    document.body.removeChild(mirror);

    const lineH = parseFloat(style.lineHeight) || 20;
    const x = Math.max(rect.left + 8, Math.min(rect.right - 20, mRect.left - scrollX));
    const y = Math.max(rect.top + 4, Math.min(rect.bottom - lineH, mRect.top - scrollY));
    return { left: x, top: y, bottom: y + lineH };
  }

  function setNativeValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement?.prototype : window.HTMLInputElement?.prototype;
    const desc = proto ? Object.getOwnPropertyDescriptor(proto, "value") : null;
    if (desc && typeof desc.set === "function") {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  function replaceContentEditableToken(el, cutLen, text) {
    el.focus();
    const sel = window.getSelection();
    if (cutLen > 0 && sel && sel.rangeCount > 0) {
      const node = sel.focusNode;
      const offset = sel.focusOffset;
      if (node && node.nodeType === 3 && offset >= cutLen) {
        const r = document.createRange();
        r.setStart(node, offset - cutLen);
        r.setEnd(node, offset);
        sel.removeAllRanges();
        sel.addRange(r);
      } else {
        for (let i = 0; i < cutLen; i++) {
          sel.modify("extend", "backward", "character");
        }
      }
    }
    const ok = document.execCommand("insertText", false, text);
    if (!ok && sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0);
      r.deleteContents();
      const tn = document.createTextNode(text);
      r.insertNode(tn);
      r.setStartAfter(tn);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
  }

  function chipShortcutLabel(i) {
    if (i === activeIdx) return "Tab";
    if (i < 9) return tabHeld ? `Tab+${i + 1}` : `+${i + 1}`;
    return "";
  }

  function render() {
    if (!items.length || isBoxEmptyOrGone(activeEl)) return hide(true);
    const elBox = activeEl.getBoundingClientRect();
    if (elBox.width === 0 && elBox.height === 0) return hide(true);

    const token = lastRes?.activeToken || "";
    const isLight = detectIsLight(activeEl);
    cap.className = `cap ${expandedMore ? "shelf" : "bar"}${isLight ? " light" : ""}${tabHeld ? " tab-held" : ""}`;

    if (!expandedMore) {
      const chipsHtml = items.slice(0, 5).map((s, i) => {
        const badge = chipShortcutLabel(i);
        return `
          <li class="chip ${i === activeIdx ? "on" : ""}" data-i="${i}" role="option" aria-selected="${i === activeIdx}">
            <span>${highlightPrefix(s.display, s.replaceToken ? token : "")}</span>
            ${badge ? `<span class="kbd">${badge}</span>` : ""}
          </li>
        `;
      }).join("");

      cap.innerHTML = `
        <ul class="bar-list" role="listbox">${chipsHtml}</ul>
        ${lastRes?.hasMore ? `<span class="bar-sep"></span><button id="more-btn" class="mini-btn" type="button" title="More English suggestions (+)">+ More</button>` : ""}
        <button id="pause-btn" class="mini-btn" type="button" title="Pause OmniComplete on this site">⏸</button>
      `;
    } else {
      const rowsHtml = items.map((s, i) => {
        const badge = i === activeIdx ? "Tab" : i < 9 ? `Tab+${i + 1}` : "";
        const tag = s.fromMore
          ? `<span class="tag">More</span>`
          : s.meta === "Phrase" || s.meta === "Contraction"
          ? `<span class="tag">${esc(s.meta)}</span>`
          : "";
        return `
          <li class="row ${i === activeIdx ? "on" : ""}" data-i="${i}" role="option" aria-selected="${i === activeIdx}">
            <div class="word-wrap">
              <span>${highlightPrefix(s.display, s.replaceToken ? token : "")}</span>
              ${tag}
            </div>
            ${badge ? `<span class="kbd">${badge}</span>` : ""}
          </li>
        `;
      }).join("");

      cap.innerHTML = `
        <ul class="shelf-list" role="listbox">${rowsHtml}</ul>
        <div class="shelf-ftr">
          <button id="more-btn" class="mini-btn" type="button">Less</button>
          <span>Tab / Tab+2..9</span>
          <button id="pause-btn" class="mini-btn" type="button">Pause site</button>
        </div>
      `;
    }

    cap.querySelectorAll("[data-i]").forEach((el) => {
      el.addEventListener("mousedown", (e) => {
        e.preventDefault();
        accept(Number(el.dataset.i));
      });
    });

    const moreBtn = sh.getElementById("more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        if (!activeEl) return;
        requestSuggest(activeEl, { includeMore: !expandedMore, force: true });
      });
    }

    const pauseBtn = sh.getElementById("pause-btn");
    if (pauseBtn) {
      pauseBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        safeSend({ type: "OMNI_PAUSE_SITE", payload: { domain: location.hostname, paused: true } }, () => {
          hide(true);
        });
      });
    }

    cap.style.display = "";
    cap.hidden = false;
    const rect = getCaretRect(activeEl);
    const boxH = cap.offsetHeight || (expandedMore ? 260 : 38);
    const boxW = cap.offsetWidth || 260;

    const top = rect.top > boxH + 14 ? rect.top - boxH - 8 : Math.min(window.innerHeight - boxH - 8, rect.bottom + 8);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - boxW - 10));

    cap.style.top = `${Math.round(top)}px`;
    cap.style.left = `${Math.round(left)}px`;
    watchEmpty(activeEl);
  }

  function accept(idx) {
    const it = items[idx];
    const el = activeEl;
    const resSnap = lastRes;
    if (!it || !el || !el.isConnected || !resSnap) return hide(true);

    clearTimeout(timer);
    requestSeq += 1;
    tabHeld = false;
    tabComboUsed = false;
    expandedMore = false;
    mutedToken = "";
    isInserting = true;

    try {
      if (el.isContentEditable) {
        if (it.replaceToken && resSnap.activeToken) {
          if (it.display.toLowerCase().startsWith(resSnap.activeToken.toLowerCase())) {
            const suffix = it.display.slice(resSnap.activeToken.length) + " ";
            replaceContentEditableToken(el, 0, suffix);
          } else {
            replaceContentEditableToken(el, resSnap.activeToken.length, it.display + " ");
          }
        } else {
          replaceContentEditableToken(el, 0, it.display + " ");
        }
      } else {
        const p = el.selectionStart ?? el.value.length;
        const bef = el.value.slice(0, p);
        const aft = el.value.slice(p);
        const cut = it.replaceToken && resSnap.activeToken ? resSnap.activeToken.length : 0;
        const needSpace = !it.replaceToken && bef.length && !/\s$/.test(bef) ? " " : "";
        const nxt = bef.slice(0, bef.length - cut) + needSpace + it.display + " ";
        setNativeValue(el, nxt + aft);
        el.setSelectionRange(nxt.length, nxt.length);
        el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: it.display + " " }));
      }
    } finally {
      pendingSuggest = true;
      setTimeout(() => {
        isInserting = false;
        if (!el || !el.isConnected || Date.now() < justSubmittedUntil) return hide(true);
        if (document.activeElement !== el) {
          try { el.focus({ preventScroll: true }); } catch {}
        }
        const nextText = getTextBeforeCaret(el);
        if (isBoxEmptyOrGone(el) || !nextText.trim()) return hide(true);
        activeEl = el;
        requestSuggest(el, { includeMore: false, force: false });
      }, 20);
    }

    safeSend({
      type: "OMNI_LEARN",
      payload: {
        prev2Word: resSnap.prev2Word || "",
        prevWord: resSnap.prevWord || "",
        selectedWord: it.word,
        typedPrefix: resSnap.activeToken || "",
      },
    });
  }

  function requestSuggest(el, { includeMore = false, force = false } = {}) {
    if (isInserting || Date.now() < justSubmittedUntil) {
      pendingSuggest = false;
      return;
    }
    if (isBoxEmptyOrGone(el)) return hide(true);
    const text = getTextBeforeCaret(el);
    if (!text.trim()) return hide(true);

    pendingSuggest = true;
    const seq = ++requestSeq;
    if (/\s$/.test(text) && !force) {
      safeSend({ type: "OMNI_OBSERVE", payload: { text } });
    }

    safeSend(
      { type: "OMNI_SUGGEST", payload: { text, domain: location.hostname, includeMore, force } },
      (r) => {
        if (seq !== requestSeq || isInserting) return;
        pendingSuggest = false;
        if (!activeEl || !activeEl.isConnected) return hide(true);
        if (!r || !r.allowed || !r.suggestions?.length) {
          queuedTabDigit = -1;
          return hide();
        }
        themePref = r.cfg?.theme || "auto";
        if (!force && mutedToken && r.activeToken === mutedToken) {
          queuedTabDigit = -1;
          return;
        }
        if (r.activeToken !== mutedToken) mutedToken = "";
        lastRes = r;
        items = r.suggestions;
        expandedMore = includeMore;
        activeIdx = 0;

        if (queuedTabDigit >= 0) {
          const pick = queuedTabDigit;
          queuedTabDigit = -1;
          accept(items[pick] ? pick : 0);
          return;
        }
        render();
      }
    );
  }

  function extractDigit(e) {
    const m = (e.code || "").match(/^(?:Digit|Numpad)([1-9])$/);
    if (m) return Number(m[1]);
    if (/^[1-9]$/.test(e.key)) return Number(e.key);
    return 0;
  }

  // Capture on `window` so Gemini AI / Angular / React handlers can't steal Tab focus before us
  window.addEventListener("input", (e) => {
    if (isInserting || Date.now() < justSubmittedUntil) return;
    const rawTarget = e.composedPath ? e.composedPath()[0] : e.target;
    const el = resolveEditable(rawTarget);
    if (!isEditable(el) || isBoxEmptyOrGone(el)) return hide(true);
    activeEl = el;
    const text = getTextBeforeCaret(el);
    if (!text.trim()) return hide(true);

    pendingSuggest = true;
    queuedTabDigit = -1;
    clearTimeout(timer);
    requestSeq += 1;
    timer = setTimeout(() => requestSuggest(activeEl, { includeMore: false }), 65);
  }, sig);

  window.addEventListener("beforeinput", (e) => {
    if (tabHeld && (!cap.hidden || pendingSuggest) && /^[1-9]$/.test(e.data || "")) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }, sig);

  window.addEventListener("keypress", (e) => {
    if (tabHeld && (!cap.hidden || pendingSuggest) && (e.key === "Tab" || extractDigit(e))) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }, sig);

  window.addEventListener("keyup", (e) => {
    if (e.key === "Tab") {
      if (tabHeld) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const hadCombo = tabComboUsed;
        const idxToAccept = activeIdx;
        tabHeld = false;
        tabComboUsed = false;
        if (!hadCombo) {
          if (!cap.hidden && items.length > 0) accept(idxToAccept);
          else if (pendingSuggest) queuedTabDigit = idxToAccept;
        } else if (!cap.hidden) {
          render();
        }
      }
      return;
    }

    if (isInserting || Date.now() < justSubmittedUntil || e.ctrlKey || e.metaKey || e.altKey) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "Escape", "Shift"].includes(e.key)) return;
    const rawTarget = e.composedPath ? e.composedPath()[0] : e.target;
    const el = resolveEditable(rawTarget) || resolveEditable(document.activeElement);
    if (!isEditable(el)) return;
    if (isBoxEmptyOrGone(el)) return hide(true);

    if (el !== activeEl) {
      activeEl = el;
      pendingSuggest = true;
      clearTimeout(timer);
      requestSeq += 1;
      timer = setTimeout(() => requestSuggest(activeEl, { includeMore: false }), 75);
    }
  }, sig);

  document.addEventListener("selectionchange", () => {
    if (!cap.hidden && !isInserting && isBoxEmptyOrGone(activeEl)) {
      hide(true);
    }
  }, sig);

  window.addEventListener("keydown", (e) => {
    const rawTarget = e.composedPath ? e.composedPath()[0] : e.target;
    const focusedEditable = resolveEditable(rawTarget) || resolveEditable(document.activeElement);

    if (e.ctrlKey && e.code === "Space" && isEditable(focusedEditable)) {
      e.preventDefault();
      e.stopPropagation();
      activeEl = focusedEditable;
      requestSuggest(activeEl, { includeMore: !expandedMore, force: true });
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      justSubmittedUntil = Date.now() + 350;
      hide(true);
      return;
    }

    if ((e.key === "Backspace" || e.key === "Delete") && !cap.hidden && activeEl) {
      setTimeout(() => {
        if (!isInserting && !cap.hidden && isBoxEmptyOrGone(activeEl)) hide(true);
      }, 0);
    }

    const capsuleLive = !cap.hidden && items.length > 0;
    const inActiveBox = pendingSuggest && isEditable(focusedEditable || activeEl);

    if (e.key === "Tab" && !e.shiftKey && (capsuleLive || inActiveBox)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (!e.repeat) {
        tabHeld = true;
        tabComboUsed = false;
        if (capsuleLive) render();
      }
      return;
    }

    if (tabHeld && (capsuleLive || inActiveBox)) {
      const digit = extractDigit(e);
      if (digit >= 1 && digit <= 9) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const idx = digit - 1;
        tabComboUsed = true;
        tabHeld = false;
        if (capsuleLive && items[idx]) accept(idx);
        else if (inActiveBox) queuedTabDigit = idx;
        return;
      }
    }

    if (!capsuleLive) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      if (!expandedMore && lastRes?.hasMore && activeEl) {
        requestSuggest(activeEl, { includeMore: true, force: true });
        return;
      }
      activeIdx = (activeIdx + 1) % items.length;
      render();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      if (expandedMore && activeIdx === 0 && activeEl) {
        requestSuggest(activeEl, { includeMore: false, force: true });
        return;
      }
      activeIdx = (activeIdx - 1 + items.length) % items.length;
      render();
    } else if (e.altKey && /^[1-9]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (items[idx]) {
        e.preventDefault();
        e.stopPropagation();
        accept(idx);
      }
    } else if (e.key === "Escape") {
      mutedToken = lastRes?.activeToken || "";
      hide(false);
    }
  }, sig);

  window.addEventListener("mousedown", (e) => {
    if (cap.hidden) return;
    const path = e.composedPath ? e.composedPath() : [e.target];
    if (path.includes(host) || (activeEl && path.includes(activeEl))) return;
    hide(true);
  }, sig);

  window.addEventListener("submit", () => {
    justSubmittedUntil = Date.now() + 350;
    hide(true);
  }, sig);

  window.addEventListener("scroll", (e) => {
    if (cap.hidden) return;
    if (
      e.target === document ||
      e.target === document.documentElement ||
      e.target === activeEl ||
      (activeEl && e.target.contains && e.target.contains(activeEl))
    ) {
      hide();
    }
  }, sig);

  window.addEventListener("resize", () => { if (!cap.hidden) hide(); }, { signal: ac.signal });

  window.addEventListener("blur", () => {
    setTimeout(() => {
      if (cap.hidden) return;
      const ae = document.activeElement;
      if (ae && (ae === activeEl || (activeEl && activeEl.contains(ae)) || (ae.closest && ae.closest("#omnicomplete-capsule-host")))) {
        return;
      }
      hide();
    }, 150);
  }, sig);
})();
