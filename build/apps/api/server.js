import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AutocompleteEngine } from "../../packages/engine/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const DATA_DIR = path.join(ROOT, "data");
const STATE_PATH = path.join(DATA_DIR, "user-state.json");
const PORT = Number(process.env.PORT || 3000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
};

const engine = new AutocompleteEngine();
const bootInfo = engine.loadAll({
  dictionary: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "dictionary.json"), "utf-8")),
  bigrams: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "bigrams.json"), "utf-8")),
  places: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "places.json"), "utf-8")),
});

if (fs.existsSync(STATE_PATH)) {
  try { engine.importUserState(JSON.parse(fs.readFileSync(STATE_PATH, "utf-8"))); } catch {}
}

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(STATE_PATH, JSON.stringify(engine.exportUserState(), null, 2), "utf-8"); } catch {}
  }, 250);
}

function sendJson(res, code, data) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}

function domainTone(domain = "") {
  const d = domain.toLowerCase();
  if (/mail\.google|outlook|linkedin|docs\.google|notion/.test(d)) return "formal";
  if (/web\.whatsapp|instagram|discord|telegram|x\.com/.test(d)) return "casual";
  if (/github|gitlab|stackoverflow|vercel|localhost/.test(d)) return "tech";
  return "neutral";
}

async function queryGooglePlaces(input, lat, lng) {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key || !input) return null;
  try {
    const body = { input };
    if (lat && lng) body.locationBias = { circle: { center: { latitude: Number(lat), longitude: Number(lng) }, radius: 15000 } };
    const r = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
      body: JSON.stringify(body),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return (j.suggestions || []).map((s) => s.placePrediction?.text?.text).filter(Boolean).slice(0, 6);
  } catch { return null; }
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const { pathname, searchParams } = urlObj;

  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
    return res.end();
  }

  try {
    if (pathname === "/v1/health" && req.method === "GET") return sendJson(res, 200, { status: "ok", ...bootInfo, wordCount: engine.wordMap.size });
    if (pathname === "/v1/suggest" && req.method === "POST") {
      const b = await readBody(req);
      return sendJson(res, 200, engine.suggest(b.text || "", {
        limit: Number(b.limit || 8), city: b.city || "blr", coords: b.coords || null,
        tone: b.tone || domainTone(b.domain || ""), scriptMode: b.scriptMode || "roman", runBenchmark: b.runBenchmark !== false,
      }));
    }
    if (pathname === "/v1/learn" && req.method === "POST") {
      const out = engine.learn(await readBody(req));
      scheduleSave();
      return sendJson(res, 200, { ok: true, ...out });
    }
    if (pathname === "/v1/words" && req.method === "POST") {
      const b = await readBody(req);
      if (!b.word) return sendJson(res, 400, { error: "word required" });
      const entry = engine.addWord({ ...b, isCustom: true });
      scheduleSave();
      return sendJson(res, 201, { ok: true, entry });
    }
    if (pathname === "/v1/words" && req.method === "DELETE") {
      const word = searchParams.get("word") || (await readBody(req)).word;
      const del = engine.deleteWord(word);
      scheduleSave();
      return sendJson(res, 200, { ok: true, ...del });
    }
    if (pathname === "/v1/profile" && req.method === "GET") return sendJson(res, 200, engine.profile);
    if (pathname === "/v1/profile" && req.method === "PUT") {
      engine.setProfile(await readBody(req));
      scheduleSave();
      return sendJson(res, 200, { ok: true, profile: engine.profile });
    }
    if (pathname === "/v1/places" && req.method === "GET") {
      const q = searchParams.get("q") || "", city = searchParams.get("city") || "blr", lat = searchParams.get("lat"), lng = searchParams.get("lng");
      const live = await queryGooglePlaces(q, lat, lng);
      if (live?.length) return sendJson(res, 200, { source: "google-places-new", places: live });
      return sendJson(res, 200, { source: "local-offline-places", places: engine.matchPlaces(`meet at ${q}`, { city, coords: lat && lng ? { lat: Number(lat), lng: Number(lng) } : null }) });
    }
    if (pathname === "/v1/analytics" && req.method === "GET") return sendJson(res, 200, engine.getTelemetry());

    if (pathname === "/" || pathname === "/index.html") {
      res.writeHead(302, { Location: "/apps/web/index.html" });
      return res.end();
    }
    const safe = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    const full = path.join(ROOT, safe);
    if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
    fs.createReadStream(full).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 OmniComplete (PS-07) running!`);
  console.log(`   Web Studio : http://localhost:${PORT}/apps/web/index.html`);
  console.log(`   REST API   : http://localhost:${PORT}/v1/suggest`);
  console.log(`   Dictionary : ${bootInfo.wordCount.toLocaleString()} words (${bootInfo.trieStats.compressionPct}% Trie compressed)\n`);
});
