const DEFAULTS = { enabled: true, apiUrl: "http://localhost:3000", city: "blr", scriptMode: "roman", profileName: "Aniket Hinge" };
const OFFLINE = ["theek", "bahut", "bhai", "kal", "milte", "algorithm", "autocomplete", "meeting", "tomorrow", "bengaluru", "indiranagar"];

chrome.runtime.onMessage.addListener((msg, _, send) => {
  if (msg.type === "OMNI_SUGGEST") {
    chrome.storage.sync.get(DEFAULTS, async (cfg) => {
      if (!cfg.enabled) return send({ suggestions: [] });
      try {
        const r = await fetch(`${cfg.apiUrl}/v1/suggest`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: msg.payload.text, domain: msg.payload.domain, city: cfg.city, scriptMode: cfg.scriptMode, limit: 5, runBenchmark: false }),
        });
        if (r.ok) return send(await r.json());
      } catch {}
      const tok = (msg.payload.text.split(/\s+/).pop() || "").toLowerCase();
      send({ activeToken: tok, prevWord: "", suggestions: OFFLINE.filter((w) => tok && w.startsWith(tok)).slice(0, 5).map((w) => ({ word: w, display: w, tier: "exact", replaceToken: true })) });
    });
    return true;
  }
  if (msg.type === "OMNI_LEARN") {
    chrome.storage.sync.get(DEFAULTS, (cfg) => {
      fetch(`${cfg.apiUrl}/v1/learn`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg.payload) }).catch(() => {});
    });
  }
});
