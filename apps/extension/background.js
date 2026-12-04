import { AutocompleteEngine } from "./vendor/engine/index.js";
import { DEFAULT_CONFIG, evaluateSite, normalizeHost } from "./sites.js";

const STATE_KEY = "omnicomplete_user_state_v2";
const engine = new AutocompleteEngine();
let corePromise = null;
let morePromise = null;
let saveTimer = null;

async function ensureCoreReady() {
  if (!corePromise) {
    corePromise = (async () => {
      const [dictionary, bigrams, trigrams, stored] = await Promise.all([
        fetch(chrome.runtime.getURL("vendor/data/dictionary.json")).then((r) => r.json()),
        fetch(chrome.runtime.getURL("vendor/data/bigrams.json")).then((r) => r.json()),
        fetch(chrome.runtime.getURL("vendor/data/trigrams.json")).then((r) => r.json()).catch(() => ({})),
        chrome.storage.local.get([STATE_KEY]).catch(() => ({})),
      ]);
      const info = engine.loadAll({ dictionary, bigrams, trigrams });
      if (stored && stored[STATE_KEY]) {
        engine.importUserState(stored[STATE_KEY]);
      }
      // Warm up the extended "More" DB lazily in background
      setTimeout(() => { ensureMoreReady().catch(() => {}); }, 800);
      return info;
    })();
  }
  return corePromise;
}

async function ensureMoreReady() {
  await ensureCoreReady();
  if (!morePromise) {
    morePromise = fetch(chrome.runtime.getURL("vendor/data/more-dictionary.json"))
      .then((r) => r.json())
      .then((moreDictionary) => engine.loadMoreDictionary(moreDictionary))
      .catch(() => 0);
  }
  return morePromise;
}

function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(DEFAULT_CONFIG, (raw) => {
      const cfg = { ...DEFAULT_CONFIG, ...raw };
      if (raw?.configVersion !== 3) {
        const migrated = {
          ...cfg,
          configVersion: 3,
          enabled: true,
          siteMode: "all",
          snoozeUntil: 0,
        };
        chrome.storage.sync.set(migrated, () => resolve(migrated));
        return;
      }
      resolve(cfg);
    });
  });
}

function saveUserStateSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const snapshot = engine.exportUserState();
    chrome.storage.local.set({ [STATE_KEY]: snapshot }).catch(() => {});
  }, 500);
}

async function injectAllOpenTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
    for (const tab of tabs) {
      if (!tab?.id || tab.discarded) continue;
      chrome.scripting
        .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] })
        .catch(() => {});
    }
  } catch {}
}

chrome.runtime.onInstalled.addListener(() => {
  getConfig().catch(() => {});
  ensureCoreReady().catch(() => {});
  injectAllOpenTabs().catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg.type === "OMNI_SITE_STATUS") {
      const cfg = await getConfig();
      const site = evaluateSite(msg.payload?.domain || "", cfg);
      const info = await ensureCoreReady();
      const tel = engine.getTelemetry();
      sendResponse({
        site,
        cfg,
        stats: {
          coreWords: info.coreWordCount,
          moreWords: engine.moreWordMap.size || 34984,
          totalWords: info.coreWordCount + (engine.moreWordMap.size || 34984),
          bigrams: info.bigramCount,
          trigrams: info.trigramCount || 0,
          totalAccepts: tel.totalAccepts,
          totalCharsSaved: tel.totalCharsSaved,
        },
      });
      return;
    }

    if (msg.type === "OMNI_SUGGEST") {
      const cfg = await getConfig();
      const domain = msg.payload?.domain || "";
      const isQuickTest = domain === "popup.local";
      const site = isQuickTest
        ? { allowed: true, reason: "quick_test", label: "Quick Test", tone: cfg.tone !== "auto" ? cfg.tone : "neutral" }
        : evaluateSite(domain, cfg);

      if (!site.allowed) {
        sendResponse({ allowed: false, reason: site.reason, suggestions: [] });
        return;
      }

      await ensureCoreReady();
      const includeMore = Boolean(msg.payload?.includeMore);
      if (includeMore) await ensureMoreReady();

      const text = msg.payload?.text || "";
      const limit = includeMore ? 12 : 5;
      const res = engine.suggest(text, {
        limit,
        tone: site.tone,
        enableFuzzy: cfg.enableFuzzy !== false,
        includeMore,
        runBenchmark: false,
      });

      const trailingSpace = res.trailingSpace;
      const activeLen = (res.activeToken || "").length;
      const minChars = Number(cfg.minChars || 2);
      const force = Boolean(msg.payload?.force) || isQuickTest;

      if (!force && !trailingSpace && activeLen < minChars && res.tierUsed !== "trigger") {
        sendResponse({ allowed: true, suggestions: [], cfg, site });
        return;
      }

      sendResponse({
        allowed: true,
        ...res,
        cfg,
        site,
      });
      return;
    }

    if (msg.type === "OMNI_LEARN") {
      await ensureCoreReady();
      const out = engine.learn(msg.payload || {});
      saveUserStateSoon();
      sendResponse({ ok: true, ...out });
      return;
    }

    if (msg.type === "OMNI_OBSERVE") {
      await ensureCoreReady();
      const updated = engine.observeSentence(msg.payload?.text || "");
      if (updated) saveUserStateSoon();
      sendResponse({ ok: updated });
      return;
    }

    if (msg.type === "OMNI_PAUSE_SITE") {
      const host = normalizeHost(msg.payload?.domain || "");
      const cfg = await getConfig();
      if (host) {
        const set = new Set((cfg.pausedSites || []).map(normalizeHost));
        if (msg.payload?.paused === false) set.delete(host);
        else set.add(host);
        await chrome.storage.sync.set({ pausedSites: Array.from(set), configVersion: 3 });
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "OMNI_INJECT_TAB") {
      const tabId = msg.payload?.tabId;
      if (tabId) {
        try {
          await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] });
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: err?.message });
        }
      } else {
        sendResponse({ ok: false });
      }
      return;
    }

    if (msg.type === "OMNI_SNOOZE") {
      const minutes = Number(msg.payload?.minutes || 60);
      const until = minutes > 0 ? Date.now() + minutes * 60000 : 0;
      await chrome.storage.sync.set({ snoozeUntil: until, configVersion: 3 });
      sendResponse({ ok: true, snoozeUntil: until });
      return;
    }
  })().catch((err) => {
    sendResponse({ error: err?.message || "Engine error", suggestions: [] });
  });

  return true;
});
