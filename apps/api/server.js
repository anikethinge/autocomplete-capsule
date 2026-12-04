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
  ".zip": "application/zip",
};

const readJsonSafe = (p, fallback) => {
  try {
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf-8")) : fallback;
  } catch {
    return fallback;
  }
};

const engine = new AutocompleteEngine();
const bootInfo = engine.loadAll({
  dictionary: readJsonSafe(path.join(DATA_DIR, "dictionary.json"), []),
  moreDictionary: readJsonSafe(path.join(DATA_DIR, "more-dictionary.json"), []),
  bigrams: readJsonSafe(path.join(DATA_DIR, "bigrams.json"), {}),
  trigrams: readJsonSafe(path.join(DATA_DIR, "trigrams.json"), {}),
});

if (fs.existsSync(STATE_PATH)) {
  try {
    engine.importUserState(JSON.parse(fs.readFileSync(STATE_PATH, "utf-8")));
  } catch {}
}

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(STATE_PATH, JSON.stringify(engine.exportUserState(), null, 2), "utf-8");
    } catch {}
  }, 200);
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
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function domainTone(domain = "") {
  const d = domain.toLowerCase();
  if (/mail\.google|outlook|linkedin|docs\.google|notion|medium|substack/.test(d)) return "formal";
  if (/github|gitlab|stackoverflow|linear|atlassian|localhost/.test(d)) return "tech";
  if (/scholar\.google|arxiv|overleaf/.test(d)) return "academic";
  return "neutral";
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const { pathname, searchParams } = urlObj;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }

  try {
    if (pathname === "/v1/health" && req.method === "GET") {
      return sendJson(res, 200, {
        status: "ok",
        language: "en",
        ...bootInfo,
        wordCount: engine.getTotalWordCount(),
      });
    }

    if (pathname === "/v1/suggest" && req.method === "POST") {
      const b = await readBody(req);
      return sendJson(
        res,
        200,
        engine.suggest(b.text || "", {
          limit: Number(b.limit || (b.includeMore ? 12 : 4)),
          tone: b.tone || domainTone(b.domain || ""),
          enableFuzzy: b.enableFuzzy !== false,
          includeMore: Boolean(b.includeMore),
          runBenchmark: b.runBenchmark !== false,
        })
      );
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
      if (!entry) return sendJson(res, 400, { error: "pure English alphabetic word required" });
      scheduleSave();
      return sendJson(res, 201, { ok: true, entry });
    }

    if (pathname === "/v1/words" && req.method === "DELETE") {
      const word = searchParams.get("word") || (await readBody(req)).word;
      const del = engine.deleteWord(word);
      scheduleSave();
      return sendJson(res, 200, { ok: true, ...del });
    }

    if (pathname === "/v1/profile" && req.method === "GET") {
      return sendJson(res, 200, engine.profile);
    }

    if (pathname === "/v1/profile" && req.method === "PUT") {
      engine.setProfile(await readBody(req));
      scheduleSave();
      return sendJson(res, 200, { ok: true, profile: engine.profile });
    }

    if (pathname === "/v1/state" && req.method === "GET") {
      return sendJson(res, 200, engine.exportUserState());
    }

    if (pathname === "/v1/state" && req.method === "POST") {
      const b = await readBody(req);
      if (!b || (Object.keys(b).length === 0)) {
        for (const w of Array.from(engine.wordMap.values())) {
          w.userClicks = 0;
          w.lastUsedAt = 0;
          if (w.isCustom) engine.deleteWord(w.word);
        }
        engine.telemetry.totalAccepts = 0;
        engine.telemetry.totalCharsSaved = 0;
      } else {
        engine.importUserState(b);
      }
      scheduleSave();
      return sendJson(res, 200, { ok: true, state: engine.exportUserState() });
    }

    if (pathname === "/v1/analytics" && req.method === "GET") {
      return sendJson(res, 200, engine.getTelemetry());
    }

    if (pathname === "/studio") {
      res.writeHead(302, { Location: "/apps/web/index.html" });
      return res.end();
    }

    const reqPath = pathname === "/" ? "/index.html" : pathname;
    const safe = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
    const full = path.join(ROOT, safe);
    if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    const headers = {
      "Content-Type": MIME[path.extname(full)] || "application/octet-stream",
      "Access-Control-Allow-Origin": "*",
    };
    if (path.extname(full) === ".zip") {
      headers["Content-Disposition"] = `attachment; filename="${path.basename(full)}"`;
    }
    res.writeHead(200, headers);
    fs.createReadStream(full).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`\nOmniComplete Pure-English Studio running!`);
  console.log(`  Web Studio : http://localhost:${PORT}/apps/web/index.html`);
  console.log(`  REST API   : http://localhost:${PORT}/v1/suggest`);
  console.log(`  Core Words : ${bootInfo.coreWordCount.toLocaleString()} (${bootInfo.trieStats.compressionPct}% Trie compressed)`);
  console.log(`  More DB    : ${bootInfo.moreWordCount.toLocaleString()} words (Total: ${bootInfo.totalWordCount.toLocaleString()})`);
  console.log(`  Bigrams    : ${bootInfo.bigramCount.toLocaleString()} pairs\n`);
});
