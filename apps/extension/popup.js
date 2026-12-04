import { normalizeHost } from "./sites.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

let currentTab = null;
let currentHost = "";
let currentCfg = {
  configVersion: 3,
  enabled: true,
  siteMode: "all",
  tone: "auto",
  theme: "auto",
  minChars: 2,
};
let lastQuickRes = null;

async function getCurrentTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs?.[0] || null));
  });
}

function pingTab(tabId) {
  return new Promise((resolve) => {
    if (!tabId) return resolve(false);
    chrome.tabs.sendMessage(tabId, { type: "OMNI_PING" }, (res) => {
      if (chrome.runtime.lastError || !res?.ok) resolve(false);
      else resolve(true);
    });
  });
}

function syncSegments() {
  document.querySelectorAll(".seg[data-setting]").forEach((group) => {
    const key = group.dataset.setting;
    const val = String(currentCfg[key] ?? "");
    group.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.val === val);
    });
  });
}

async function refreshUI() {
  currentTab = await getCurrentTab();
  const url = currentTab?.url || "";
  const isHttp = url.startsWith("http://") || url.startsWith("https://");
  try {
    currentHost = isHttp ? new URL(url).hostname : "";
  } catch {
    currentHost = "";
  }

  let injected = isHttp ? await pingTab(currentTab?.id) : false;
  if (isHttp && !injected && currentTab?.id) {
    await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "OMNI_INJECT_TAB", payload: { tabId: currentTab.id } }, () => resolve());
    });
    injected = await pingTab(currentTab.id);
  }

  chrome.runtime.sendMessage({ type: "OMNI_SITE_STATUS", payload: { domain: currentHost } }, (res) => {
    if (chrome.runtime.lastError || !res) {
      $("site-pill").textContent = "Worker error";
      $("site-pill").classList.add("off");
      return;
    }
    const { cfg, site, stats } = res;
    currentCfg = { ...currentCfg, ...cfg };
    $("enabled").checked = Boolean(currentCfg.enabled);
    syncSegments();

    $("site-host").textContent = currentHost || (url.startsWith("chrome") ? "Chrome System Page" : "Browser Page");
    const pill = $("site-pill");
    const reloadBtn = $("reload-tab-btn");

    if (!isHttp) {
      pill.textContent = "Restricted";
      pill.classList.add("off");
      reloadBtn.hidden = true;
    } else if (!injected) {
      pill.textContent = "Refresh tab";
      pill.classList.add("off");
      reloadBtn.hidden = false;
    } else if (normalizeHost(currentHost) === "docs.google.com") {
      pill.textContent = "Canvas Editor";
      pill.classList.add("off");
      reloadBtn.hidden = true;
    } else if (site.allowed) {
      pill.textContent = `Active · ${site.tone}`;
      pill.classList.remove("off");
      reloadBtn.hidden = true;
    } else {
      pill.textContent = site.label || "Paused";
      pill.classList.add("off");
      reloadBtn.hidden = true;
    }

    const isPaused = currentHost && (cfg.pausedSites || []).some((d) => normalizeHost(d) === normalizeHost(currentHost));
    $("pause-site-btn").textContent = isPaused ? "Resume" : "Pause site";
    $("pause-site-btn").disabled = !currentHost;

    const snoozed = cfg.snoozeUntil && Date.now() < cfg.snoozeUntil;
    $("snooze-btn").textContent = snoozed ? "End Snooze" : "Snooze 1h";

    if (stats) {
      $("stat-words").textContent = `${stats.totalWords.toLocaleString()} English words`;
      $("stat-saved").textContent = `${stats.totalCharsSaved.toLocaleString()} chars saved`;
    }
  });
}

function saveSetting(updates) {
  currentCfg = { ...currentCfg, ...updates, configVersion: 3 };
  syncSegments();
  chrome.storage.sync.set(currentCfg, refreshUI);
}

$("enabled").addEventListener("change", () => {
  saveSetting({ enabled: $("enabled").checked });
});

document.querySelectorAll(".seg[data-setting]").forEach((group) => {
  const key = group.dataset.setting;
  group.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const raw = btn.dataset.val;
      const val = key === "minChars" ? Number(raw) : raw;
      saveSetting({ [key]: val });
    });
  });
});

$("pause-site-btn").addEventListener("click", () => {
  if (!currentHost) return;
  const resume = $("pause-site-btn").textContent === "Resume";
  chrome.runtime.sendMessage(
    { type: "OMNI_PAUSE_SITE", payload: { domain: currentHost, paused: !resume } },
    refreshUI
  );
});

$("snooze-btn").addEventListener("click", () => {
  const ending = $("snooze-btn").textContent === "End Snooze";
  chrome.runtime.sendMessage(
    { type: "OMNI_SNOOZE", payload: { minutes: ending ? 0 : 60 } },
    refreshUI
  );
});

$("reload-tab-btn").addEventListener("click", () => {
  if (!currentTab?.id) return;
  chrome.tabs.reload(currentTab.id, {}, () => setTimeout(refreshUI, 700));
});

function runQuickTest() {
  const inp = $("quick-test-input");
  const text = inp.value;
  const box = $("quick-chips");
  if (!text.trim()) {
    box.innerHTML = `<span class="sub">Ready — type above to preview</span>`;
    return;
  }
  chrome.runtime.sendMessage(
    { type: "OMNI_SUGGEST", payload: { text, domain: "popup.local", includeMore: false, force: true } },
    (r) => {
      if (chrome.runtime.lastError || !r?.suggestions?.length) {
        box.innerHTML = `<span class="sub">No matches</span>`;
        return;
      }
      lastQuickRes = r;
      box.innerHTML = r.suggestions.slice(0, 4).map((s, idx) => `<button type="button" class="q-chip" data-qidx="${idx}">${esc(s.display)}</button>`).join("");
      box.querySelectorAll(".q-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = r.suggestions[Number(btn.dataset.qidx)];
          if (!item) return;
          const cut = item.replaceToken && r.activeToken ? r.activeToken.length : 0;
          const bef = inp.value;
          const sp = !item.replaceToken && bef.length && !/\s$/.test(bef) ? " " : "";
          inp.value = bef.slice(0, bef.length - cut) + sp + item.display + " ";
          inp.focus();
          runQuickTest();
        });
      });
    }
  );
}

$("quick-test-input").addEventListener("input", runQuickTest);

refreshUI();
