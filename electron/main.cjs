const { app, BrowserWindow, globalShortcut, Menu, Tray, screen, nativeImage } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_ROOT = path.resolve(__dirname, "..");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

let studioWindow = null;
let hudWindow = null;
let tray = null;
let localServer = null;
let axProcess = null;
let engine = null;
let serverPort = 45777;
let hideTimer = null;

let hudState = {
  visible: false,
  suggestions: [],
  activeIndex: 0,
  activeToken: "",
  prevWord: "",
  tierUsed: "exact",
};

function getUserStateFile() {
  return path.join(app.getPath("userData"), "user-state.json");
}

function persistUserState() {
  if (!engine) return;
  try {
    fs.writeFileSync(getUserStateFile(), JSON.stringify(engine.exportUserState(), null, 2), "utf-8");
  } catch {}
}

function sendToAxWatcher(obj) {
  if (axProcess && axProcess.stdin && !axProcess.stdin.destroyed) {
    axProcess.stdin.write(JSON.stringify(obj) + "\n");
  }
}

function hideHudNow() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  hudState.visible = false;
  hudState.suggestions = [];
  hudState.activeIndex = 0;
  if (hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible()) {
    hudWindow.hide();
  }
}

function scheduleHideHud(delayMs = 250) {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideHudNow();
  }, delayMs);
}

function placeAndShowHud(x, y) {
  if (!hudWindow || hudWindow.isDestroyed()) return;
  const count = Math.min(4, hudState.suggestions.length);
  if (!count) return hideHudNow();

  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  const width = 224;
  const height = count * 32 + 14;
  const display = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
  const bounds = display.workArea;

  const clampedX = Math.max(bounds.x + 8, Math.min(Math.round(x), bounds.x + bounds.width - width - 8));
  const aboveY = Math.round(y) - height - 12;
  const finalY = aboveY >= bounds.y + 8 ? aboveY : Math.round(y) + 26;

  hudWindow.setBounds({ x: clampedX, y: finalY, width, height }, false);
  hudState.visible = true;
  if (!hudWindow.isVisible()) {
    hudWindow.showInactive();
  }
}

function acceptHudSelection(indexOverride = null) {
  const idx = indexOverride ?? hudState.activeIndex;
  const item = hudState.suggestions[idx];
  if (!item || !engine) return hideHudNow();

  const deleteCount = item.replaceToken && hudState.activeToken ? hudState.activeToken.length : 0;
  const textToInsert = item.display + " ";

  engine.learn({
    prevWord: hudState.prevWord,
    selectedWord: item.word,
    typedPrefix: hudState.activeToken,
  });
  persistUserState();

  hideHudNow();
  sendToAxWatcher({ cmd: "insert", deleteCount, text: textToInsert });
}

function handleCursorUpdate({ snippet, x, y }) {
  if (!engine) return;
  if (!snippet || !snippet.trim()) {
    scheduleHideHud(180);
    return;
  }

  const res = engine.suggest(snippet, {
    limit: 4,
    tone: "neutral",
    runBenchmark: false,
    enableFuzzy: true,
  });

  if (!res.suggestions || res.suggestions.length === 0) {
    scheduleHideHud(180);
    return;
  }

  hudState.suggestions = res.suggestions.slice(0, 4);
  hudState.activeIndex = 0;
  hudState.activeToken = res.activeToken;
  hudState.prevWord = res.prevWord;
  hudState.tierUsed = res.tierUsed;

  const pt = typeof x === "number" && x >= 0 && typeof y === "number" && y >= 0
    ? { x, y }
    : screen.getCursorScreenPoint();
  placeAndShowHud(pt.x, pt.y);
}

function startAxWatcher() {
  const watcherBin = app.isPackaged
    ? path.join(process.resourcesPath, "ax-watcher")
    : path.join(APP_ROOT, "electron", "ax-watcher");

  if (!fs.existsSync(watcherBin)) return;

  axProcess = spawn(watcherBin, [], { stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";

  axProcess.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf-8");
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === "cursor") {
          handleCursorUpdate(msg);
        } else if (msg.type === "hide") {
          scheduleHideHud(120);
        }
      } catch {}
    }
  });
}

async function initEngine() {
  const modUrl = pathToFileURL(path.join(APP_ROOT, "packages/engine/index.js")).href;
  const { AutocompleteEngine } = await import(modUrl);
  engine = new AutocompleteEngine();

  const dictionary = JSON.parse(fs.readFileSync(path.join(APP_ROOT, "data/dictionary.json"), "utf-8"));
  const morePath = path.join(APP_ROOT, "data/more-dictionary.json");
  const moreDictionary = fs.existsSync(morePath) ? JSON.parse(fs.readFileSync(morePath, "utf-8")) : [];
  const bigrams = JSON.parse(fs.readFileSync(path.join(APP_ROOT, "data/bigrams.json"), "utf-8"));
  const triPath = path.join(APP_ROOT, "data/trigrams.json");
  const trigrams = fs.existsSync(triPath) ? JSON.parse(fs.readFileSync(triPath, "utf-8")) : {};
  engine.loadAll({ dictionary, moreDictionary, bigrams, trigrams });

  const stateFile = getUserStateFile();
  if (fs.existsSync(stateFile)) {
    try { engine.importUserState(JSON.parse(fs.readFileSync(stateFile, "utf-8"))); } catch {}
  }
}

function startLocalServer() {
  return new Promise((resolve) => {
    localServer = http.createServer((req, res) => {
      const urlObj = new URL(req.url, "http://127.0.0.1");
      const pathname = urlObj.pathname;

      if (pathname === "/v1/hud" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify(hudState));
      }

      if (pathname === "/v1/hud/accept" && req.method === "POST") {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
          try {
            const { index } = JSON.parse(raw || "{}");
            acceptHudSelection(typeof index === "number" ? index : null);
          } catch {}
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end('{"ok":true}');
        });
        return;
      }

      const rel = pathname === "/" ? "/apps/web/index.html" : pathname;
      const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
      const fullPath = path.join(APP_ROOT, safe);

      if (!fullPath.startsWith(APP_ROOT) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        return res.end("Not Found");
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(fs.readFileSync(fullPath));
    });

    localServer.listen(45777, "127.0.0.1", () => resolve(45777));
    localServer.on("error", () => {
      localServer.listen(0, "127.0.0.1", () => resolve(localServer.address().port));
    });
  });
}

function createHudWindow(port) {
  hudWindow = new BrowserWindow({
    width: 224,
    height: 142,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    focusable: false,
    hasShadow: false,
    skipTaskbar: true,
    type: "panel",
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hudWindow.setAlwaysOnTop(true, "screen-saver", 1);
  hudWindow.loadURL(`http://127.0.0.1:${port}/apps/web/hud.html`);
}

function createStudioWindow(port) {
  studioWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 880,
    minHeight: 620,
    title: "OmniComplete",
    titleBarStyle: "hiddenInset",
    backgroundColor: "#0b0f19",
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  studioWindow.loadURL(`http://127.0.0.1:${port}/apps/web/index.html`);
  studioWindow.on("closed", () => { studioWindow = null; });
}

function setupTray() {
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle("OC");
  tray.setToolTip("OmniComplete");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Open OmniComplete (⌘⇧Space)",
        click: () => {
          if (!studioWindow) createStudioWindow(serverPort);
          else { studioWindow.show(); studioWindow.focus(); }
        },
      },
      { type: "separator" },
      { label: "Quit OmniComplete", click: () => app.quit() },
    ])
  );
}

app.whenReady().then(async () => {
  await initEngine();
  serverPort = await startLocalServer();
  createHudWindow(serverPort);
  createStudioWindow(serverPort);
  setupTray();
  startAxWatcher();

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
    ])
  );

  globalShortcut.register("CommandOrControl+Shift+Space", () => {
    if (!studioWindow) createStudioWindow(serverPort);
    else if (studioWindow.isVisible() && studioWindow.isFocused()) studioWindow.hide();
    else { studioWindow.show(); studioWindow.focus(); }
  });

  app.on("activate", () => {
    if (!studioWindow) createStudioWindow(serverPort);
    else studioWindow.show();
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  if (axProcess) axProcess.kill();
  if (localServer) localServer.close();
});

app.on("window-all-closed", () => {
  // Keep running in background so typing across Mac apps works
});
