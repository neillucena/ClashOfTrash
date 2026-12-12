'use strict';
/* Clash of Trash: Windows desktop shell (Electron).

   Loads the same static build the Android app uses (../www, copied to ./www by prepare-www.js) and talks to
   Supabase directly from the page, exactly like the mobile app does.

   Why a custom protocol instead of file://:
   - the pages use absolute URLs (/config.js, /login.html, /fonts/...), which file:// cannot resolve;
   - Supabase keeps the login in localStorage, which needs a stable origin (a random localhost port would
     log the player out on every launch).
   So www/ is served from app://clashoftrash/, with the same "no extension -> index.html" fallback the
   Capacitor app has. */

const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SCHEME = 'app';
const HOST = 'clashoftrash';
const ORIGIN = SCHEME + '://' + HOST;
const START_URL = ORIGIN + '/index.html';
const WWW = app.isPackaged ? path.join(process.resourcesPath, 'www') : path.join(__dirname, 'www');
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

  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { return notFound(400, 'Bad request'); }
  if (rel === '/' || rel === '') rel = '/index.html';

  let file = path.normalize(path.join(WWW, rel));
  if (file !== WWW && !file.startsWith(WWW + path.sep)) return notFound(403, 'Forbidden');

  let isFile = false;
  try { isFile = (await fs.promises.stat(file)).isFile(); } catch (e) { /* missing */ }
  if (!isFile) {
    // A real file that is missing is a 404; a "page-like" path falls back to the game, like the Android app.
    if (path.extname(rel)) return notFound(404, 'Not found');
    file = path.join(WWW, 'index.html');
  }

  const headers = {};
  const range = request.headers.get('range'); // lets <audio> seek and stream the music
  if (range) headers.range = range;
  const res = await net.fetch(pathToFileURL(file).toString(), { headers, bypassCustomProtocolHandlers: true });

  const out = new Headers(res.headers);
  const type = MIME[path.extname(file).toLowerCase()];
  if (type) out.set('content-type', type);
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

/* Launcher: a small splash that looks for a newer version on the update server (see build.publish in
   package.json), downloads it, installs it and restarts. If the check fails, takes too long or there is no
   update, the game just opens. Only the installed (setup) version updates itself: the portable exe cannot
   replace itself, and `npm start` skips the check. */
const CHECK_TIMEOUT_MS = 12000;

function runLauncher() {
  const portable = !!process.env.PORTABLE_EXECUTABLE_DIR;
  if (!app.isPackaged || portable) { createWindow(); return; }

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
  let timer = null;
  const closeSplash = () => { if (!splash.isDestroyed()) splash.close(); };
  const launch = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    const game = createWindow();
    game.once('ready-to-show', closeSplash);
    setTimeout(closeSplash, 8000);
  };
  splash.on('closed', () => { if (!finished) app.quit(); }); // player closed the launcher
  splash.once('ready-to-show', () => {
    splash.show();
    splash.webContents.executeJavaScript('setVersion(' + JSON.stringify(app.getVersion()) + ')').catch(() => {});
    say('Checking for updates...');
  });
  splash.loadFile(path.join(__dirname, 'launcher.html'));

  const { autoUpdater } = require('electron-updater');
  autoUpdater.logger = console;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // an update that finishes while playing installs when the game is closed
  autoUpdater.allowPrerelease = false;

  timer = setTimeout(launch, CHECK_TIMEOUT_MS); // slow or no connection: just play
  autoUpdater.on('checking-for-update', () => say('Checking for updates...'));
  autoUpdater.on('update-not-available', () => launch());
  autoUpdater.on('update-available', (info) => {
    clearTimeout(timer);
    say('Downloading update ' + info.version + '...', 0);
  });
  autoUpdater.on('download-progress', (p) => say('Downloading update... ' + Math.round(p.percent) + '%', p.percent));
  autoUpdater.on('update-downloaded', () => {
    if (finished) return; // already playing: it installs on exit instead
    say('Installing update...', 100);
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 900);
  });
  autoUpdater.on('error', (err) => {
    console.warn('Update check failed:', err && err.message);
    launch();
  });
  autoUpdater.checkForUpdates().catch(() => launch());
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
