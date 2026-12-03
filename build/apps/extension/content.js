(() => {
  if (window.__omniInjected) return;
  window.__omniInjected = true;
  let activeEl = null, items = [], activeIdx = 0, lastRes = null, timer = null;

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;z-index:2147483647;top:0;left:0;pointer-events:none;";
  document.documentElement.appendChild(host);
  const sh = host.attachShadow({ mode: "open" });
  sh.innerHTML = `<style>
    .pill{position:fixed;pointer-events:auto;min-width:220px;max-width:340px;background:#121826;color:#edf2ff;border:1px solid #6366f1;border-radius:10px;box-shadow:0 14px 32px rgba(0,0,0,.45);font:13px -apple-system,sans-serif;overflow:hidden}
    .pill[hidden]{display:none}
    .hdr{display:flex;justify-content:space-between;padding:4px 8px;background:#1a2234;font-size:11px;color:#94a3b8;border-bottom:1px solid #263147}
    ul{list-style:none;margin:0;padding:0}
    li{display:flex;justify-content:space-between;padding:7px 10px;cursor:pointer;gap:8px}
    li.on,li:hover{background:rgba(99,102,241,.28)}
    .tag{font-size:10px;text-transform:uppercase;font-weight:700;padding:2px 5px;border-radius:4px;background:rgba(6,182,212,.2);color:#22d3ee}
  </style><div id="p" class="pill" hidden><div class="hdr"><span>OmniComplete</span><span>Tab / ↑↓</span></div><ul id="l"></ul></div>`;

  const pill = sh.getElementById("p"), list = sh.getElementById("l");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const isSensitive = (el) => {
    if (el.tagName === "INPUT" && !["text", "search", "email", "url"].includes((el.type || "text").toLowerCase())) return true;
    return /pass|pwd|otp|cvv|card|pin|ssn|secret/.test(`${el.name} ${el.id} ${el.autocomplete} ${el.placeholder}`.toLowerCase());
  };
  const editable = (el) => el && !isSensitive(el) && (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable);
  const hide = () => { pill.hidden = true; items = []; };

  function getText(el) {
    if (el.isContentEditable) {
      const sel = getSelection(); if (!sel?.rangeCount) return "";
      const r = sel.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(sel.focusNode, sel.focusOffset);
      return r.toString().slice(-140);
    }
    const p = el.selectionStart ?? el.value.length;
    return el.value.slice(Math.max(0, p - 140), p);
  }

  function render() {
    if (!items.length || !activeEl) return hide();
    list.innerHTML = items.map((s, i) => `<li class="${i === activeIdx ? "on" : ""}" data-i="${i}"><span>${esc(s.display)}</span><span class="tag">${esc(s.tier)}</span></li>`).join("");
    list.querySelectorAll("li").forEach((li) => li.addEventListener("mousedown", (e) => { e.preventDefault(); accept(Number(li.dataset.i)); }));
    const rect = activeEl.isContentEditable && getSelection()?.rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : activeEl.getBoundingClientRect();
    const h = Math.min(220, items.length * 34 + 30);
    pill.style.top = `${rect.top > h + 12 ? rect.top - h - 8 : rect.bottom + 8}px`;
    pill.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 350))}px`;
    pill.hidden = false;
  }

  function accept(idx) {
    const it = items[idx]; if (!it || !activeEl || !lastRes) return;
    if (activeEl.isContentEditable) {
      const ins = it.replaceToken && lastRes.activeToken && it.display.toLowerCase().startsWith(lastRes.activeToken) ? it.display.slice(lastRes.activeToken.length) + " " : it.display + " ";
      document.execCommand("insertText", false, ins);
    } else {
      const p = activeEl.selectionStart ?? activeEl.value.length, bef = activeEl.value.slice(0, p), aft = activeEl.value.slice(p);
      const cut = it.replaceToken && lastRes.activeToken ? lastRes.activeToken.length : 0;
      const nxt = bef.slice(0, bef.length - cut) + it.display + " ";
      activeEl.value = nxt + aft; activeEl.setSelectionRange(nxt.length, nxt.length);
      activeEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
    chrome.runtime.sendMessage({ type: "OMNI_LEARN", payload: { prevWord: lastRes.prevWord || "", selectedWord: it.word, typedPrefix: lastRes.activeToken || "" } });
    hide();
  }

  document.addEventListener("input", (e) => {
    if (!editable(e.target)) return hide();
    activeEl = e.target; const text = getText(activeEl); if (!text.trim()) return hide();
    clearTimeout(timer);
    timer = setTimeout(() => chrome.runtime.sendMessage({ type: "OMNI_SUGGEST", payload: { text, domain: location.hostname } }, (r) => {
      if (chrome.runtime.lastError || !r?.suggestions) return hide();
      lastRes = r; items = r.suggestions; activeIdx = 0; render();
    }), 35);
  });

  document.addEventListener("keydown", (e) => {
    if (pill.hidden || !items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); activeIdx = (activeIdx + 1) % items.length; render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); activeIdx = (activeIdx - 1 + items.length) % items.length; render(); }
    else if (e.key === "Tab") { e.preventDefault(); accept(activeIdx); }
    else if (e.key === "Escape") hide();
  }, true);
  document.addEventListener("blur", () => setTimeout(hide, 120), true);
})();
