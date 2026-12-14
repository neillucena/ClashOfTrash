'use strict';
/* Clash of Trash: Windows desktop shell (Electron).

   Loads the same static build the Android app uses (../www, copied to ./www by prepare-www.js) and talks to
   Supabase directly from the page, exactly like the mobile app does.

   Why a custom protocol instead of file://:
   - the pages use absolute URLs (/config.js, /login.html, /fonts/...), which file:// cannot resolve;
   - Supabase keeps the login in localStorage, which needs a stable origin (a random localhost port would
     log the player out on every launch).
   So the game files are served from app://clashoftrash/, with the same "no extension -> index.html"
   fallback the Capacitor app has.

   Updates (launcher): on start, the app reads manifest.json from the GitHub repo (see update-config.json),
   compares the SHA-256 of every game file with the player's copy and downloads only what changed. The
   player's copy lives in %APPDATA%\Clash of Trash\www-content; the exe ships a first copy. */

const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const CONFIG = require('./update-config.json');

const SCHEME = 'app';
const HOST = 'clashoftrash';
const ORIGIN = SCHEME + '://' + HOST;
const START_URL = ORIGIN + '/index.html';
const BUNDLED_WWW = app.isPackaged ? path.join(process.resourcesPath, 'www') : path.join(__dirname, 'www');
const CONTENT_DIR = path.join(app.getPath('userData'), 'www-content');
const STAGE_DIR = path.join(app.getPath('userData'), 'www-staging');
const LOCAL_MANIFEST = '.manifest.json';
let wwwRoot = BUNDLED_WWW; // where the game is served from (switches to CONTENT_DIR once it is ready)
const DEVTOOLS = true; // F12 / Ctrl+Shift+I, handy for diagnosing problems (same as the web version's browser console)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8'
};

// Must run before the app is ready.
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);
// The game plays music and sound effects: do not wait for a click before audio is allowed.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('com.onrender.clashoftrash.desktop');

// One window per account: a second launch just focuses the first (the game signs out other devices anyway).
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(start);
}

function notFound(status, text) {
  return new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

async function serve(request) {
  const url = new URL(request.url);
  if (url.host !== HOST) return notFound(404, 'Not found');
  const root = wwwRoot;

  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { return notFound(400, 'Bad request'); }
  if (rel === '/' || rel === '') rel = '/index.html';

  let file = path.normalize(path.join(root, rel));
  if (file !== root && !file.startsWith(root + path.sep)) return notFound(403, 'Forbidden');
  if (path.basename(file) === LOCAL_MANIFEST) return notFound(404, 'Not found');

  let isFile = false;
  try { isFile = (await fs.promises.stat(file)).isFile(); } catch (e) { /* missing */ }
  if (!isFile) {
    // A real file that is missing is a 404; a "page-like" path falls back to the game, like the Android app.
    if (path.extname(rel)) return notFound(404, 'Not found');
    file = path.join(root, 'index.html');
  }

  const headers = {};
  const range = request.headers.get('range'); // lets <audio> seek and stream the music
  if (range) headers.range = range;
  const res = await net.fetch(pathToFileURL(file).toString(), { headers, bypassCustomProtocolHandlers: true });

  const out = new Headers(res.headers);
  const type = MIME[path.extname(file).toLowerCase()];
  if (type) out.set('content-type', type);
  out.set('cache-control', 'no-cache');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

function isAppUrl(u) {
  // Not new URL(u).origin: Node reports "null" for custom schemes like app://
  return typeof u === 'string' && (u === ORIGIN || u.startsWith(ORIGIN + '/') || u.startsWith(ORIGIN + '?') || u.startsWith(ORIGIN + '#'));
}

function openExternal(u) {
  if (/^https?:\/\//i.test(u)) shell.openExternal(u);
}

function createWindow() {
  const iconFile = path.join(__dirname, 'build', 'icon.png');
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#3f7a27',
    title: 'Clash of Trash',
    icon: fs.existsSync(iconFile) ? iconFile : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  win.once('ready-to-show', () => win.show());
  win.webContents.setVisualZoomLevelLimits(1, 1); // the game has its own zoom; no browser pinch-zoom

  // Keep the player inside the game; anything on the web opens in their normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isAppUrl(url)) openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openExternal(url);
    }
  });

  // No menu bar, so give the usual shortcuts back.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = input.key;
    if (key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    } else if (key === 'Escape' && win.isFullScreen()) {
      win.setFullScreen(false);
    } else if (key === 'F5' || (input.control && key.toLowerCase() === 'r')) {
      win.webContents.reload();
      event.preventDefault();
    } else if (DEVTOOLS && (key === 'F12' || (input.control && input.shift && key.toLowerCase() === 'i'))) {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  win.loadURL(START_URL);
  return win;
}

/* ---------------- updates: manifest + changed files only ---------------- */

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const relPath = (root, rel) => path.join(root, ...rel.split('/'));
const BASE_URL = String(CONFIG.manifestUrl || '').replace(/[^/]*$/, ''); // the folder that holds manifest.json

function withTimeout(promise, ms) {
  let t;
  const timeout = new Promise((_, reject) => { t = setTimeout(() => reject(new Error('Timed out')), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

async function fetchOk(url, ms) {
  const res = await withTimeout(net.fetch(url), ms);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  return res;
}

// Only plain relative paths: a bad manifest must never write outside the content folder.
function safeRel(rel) {
  return typeof rel === 'string' && rel !== '' && rel !== LOCAL_MANIFEST && !rel.includes('\\') && !rel.includes(':') &&
    !rel.startsWith('/') && !rel.split('/').some((s) => s === '' || s === '.' || s === '..');
}

function listFiles(dir, base) {
  const list = [];
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) list.push(...listFiles(dir, rel));
    else list.push(rel);
  }
  return list;
}

function readLocalManifest() {
  try { return JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, LOCAL_MANIFEST), 'utf8')); } catch (e) { return null; }
}

// First run (or the exe itself was updated): start from the copy of the game that ships inside the exe.
function seedFromBundle() {
  fs.rmSync(CONTENT_DIR, { recursive: true, force: true });
  fs.cpSync(BUNDLED_WWW, CONTENT_DIR, { recursive: true });
  const files = {};
  for (const rel of listFiles(CONTENT_DIR, '')) {
    const buf = fs.readFileSync(relPath(CONTENT_DIR, rel));
    files[rel] = { sha256: sha256(buf), size: buf.length };
  }
  const manifest = { appVersion: app.getVersion(), version: 'bundled', files };
  fs.writeFileSync(path.join(CONTENT_DIR, LOCAL_MANIFEST), JSON.stringify(manifest)); // written last: no manifest = not ready
  return manifest;
}

function ensureContent() {
  const local = readLocalManifest();
  if (local && local.appVersion === app.getVersion() && local.files && fs.existsSync(path.join(CONTENT_DIR, 'index.html'))) return local;
  return seedFromBundle();
}

async function syncContent(local, say) {
  const res = await fetchOk(CONFIG.manifestUrl + '?t=' + Date.now(), 12000); // ?t= skips GitHub's 5 minute cache
  const remote = await withTimeout(res.json(), 12000);
  if (!remote || typeof remote.files !== 'object' || !remote.files['index.html']) throw new Error('Bad manifest');
  const rels = Object.keys(remote.files);
  for (const rel of rels) {
    const f = remote.files[rel];
    if (!safeRel(rel) || !f || !/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isFinite(f.size)) throw new Error('Bad manifest entry: ' + rel);
  }

  // What is new, changed or damaged on disk?
  const todo = rels.filter((rel) => {
    const want = remote.files[rel];
    const have = local.files[rel];
    if (!have || have.sha256 !== want.sha256) return true;
    try { return fs.statSync(relPath(CONTENT_DIR, rel)).size !== want.size; } catch (e) { return true; }
  });
  const removed = Object.keys(local.files).filter((rel) => !(rel in remote.files));
  if (!todo.length && !removed.length) return;

  // Download everything into a staging folder first, so a failed download never leaves a half-updated game.
  say('Downloading update...', 0);
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });
  const total = todo.reduce((n, rel) => n + remote.files[rel].size, 0) || 1;
  let done = 0;
  let next = 0;
  let failure = null;
  const worker = async () => {
    while (!failure && next < todo.length) {
      const rel = todo[next++];
      const want = remote.files[rel];
      const url = BASE_URL + 'files/' + rel.split('/').map(encodeURIComponent).join('/') + '?v=' + want.sha256.slice(0, 12);
      let buf = null;
      for (let attempt = 0; attempt < 3 && !buf; attempt++) {
        try {
          const got = Buffer.from(await withTimeout((await fetchOk(url, 30000)).arrayBuffer(), 30000));
          if (sha256(got) === want.sha256) buf = got;
        } catch (e) { /* try again */ }
      }
      if (!buf) { failure = new Error('Could not download ' + rel); return; }
      const dest = relPath(STAGE_DIR, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      done += want.size;
      say('Downloading update... ' + Math.round((done * 100) / total) + '%', (done * 100) / total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, todo.length) }, worker));
  if (failure) throw failure;

  // Everything arrived and matches its hash: move it in.
  say('Installing update...', 100);
  try {
    for (const rel of todo) {
      const to = relPath(CONTENT_DIR, rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(relPath(STAGE_DIR, rel), to);
    }
    for (const rel of removed) fs.rmSync(relPath(CONTENT_DIR, rel), { force: true });
    fs.writeFileSync(path.join(CONTENT_DIR, LOCAL_MANIFEST), JSON.stringify({ appVersion: app.getVersion(), version: remote.version, files: remote.files }));
  } catch (e) {
    fs.rmSync(CONTENT_DIR, { recursive: true, force: true }); // mixed state: drop it, the next launch starts clean
    throw e;
  }
}

// Never throws: whatever goes wrong, the game still opens (with the newest copy that is complete).
async function prepareContent(say) {
  let local;
  try {
    local = ensureContent();
    wwwRoot = CONTENT_DIR;
  } catch (e) {
    console.warn('Could not prepare the game files, using the built-in copy:', e && e.message);
    wwwRoot = BUNDLED_WWW;
    return;
  }
  if (CONFIG.manifestUrl) {
    say('Checking for updates...');
    try { await syncContent(local, say); } catch (e) { console.warn('Update skipped:', e && e.message); }
  }
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  if (!fs.existsSync(path.join(CONTENT_DIR, 'index.html'))) wwwRoot = BUNDLED_WWW;
}

async function runLauncher() {
  if (!app.isPackaged) { createWindow(); return; } // `npm start`: play straight from ./www

  const splash = new BrowserWindow({
    width: 420,
    height: 260,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    center: true,
    show: false,
    backgroundColor: '#a9e0ff',
    title: 'Clash of Trash',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  const say = (text, pct) => {
    if (splash.isDestroyed()) return;
    splash.webContents
      .executeJavaScript('setStatus(' + JSON.stringify(text) + ',' + (typeof pct === 'number' ? pct : 'null') + ')')
      .catch(() => {});
  };
  let finished = false;
  splash.on('closed', () => { if (!finished) app.quit(); }); // player closed the launcher
  splash.loadFile(path.join(__dirname, 'launcher.html'));
  await Promise.race([new Promise((r) => splash.once('ready-to-show', r)), sleep(3000)]);
  if (splash.isDestroyed()) return;
  splash.show();
  splash.webContents.executeJavaScript('setVersion(' + JSON.stringify(app.getVersion()) + ')').catch(() => {});

  await prepareContent(say);

  if (splash.isDestroyed()) return;
  finished = true;
  say('Starting...');
  const game = createWindow();
  const closeSplash = () => { if (!splash.isDestroyed()) splash.close(); };
  game.once('ready-to-show', closeSplash);
  setTimeout(closeSplash, 8000);
}

function start() {
  protocol.handle(SCHEME, serve);
  Menu.setApplicationMenu(null);

  // The game needs no camera, microphone, location, etc. Fullscreen and copy-to-clipboard are fine.
  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => callback(allowed.has(permission)));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => allowed.has(permission));

  runLauncher();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}

app.on('window-all-closed', () => app.quit());
