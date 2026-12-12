'use strict';
/* Copies ../www (the static build the Android app uses) into ./www so electron-builder can bundle it.
   Does not modify ../www. To refresh ../www from public/ first, run `npm run build:mobile` in the project root
   (needs SUPABASE_URL and SUPABASE_ANON_KEY), or use `build-windows-exe.bat refresh`. */
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'www');
const pub = path.join(__dirname, '..', 'public');
const dest = path.join(__dirname, 'www');

function fail(msg) {
  console.error('\n[prepare-www] ' + msg + '\n');
  process.exit(1);
}

if (!fs.existsSync(path.join(src, 'index.html'))) {
  fail('../www/index.html not found. Generate it first from the project root:\n' +
    '  set SUPABASE_URL=https://YOUR-PROJECT.supabase.co\n' +
    '  set SUPABASE_ANON_KEY=YOUR-ANON-KEY\n' +
    '  npm run build:mobile');
}

// The Supabase settings are baked into www/config.js by build-mobile.js.
const cfgFile = path.join(src, 'config.js');
const cfg = fs.existsSync(cfgFile) ? fs.readFileSync(cfgFile, 'utf8') : '';
if (!/supabaseUrl"\s*:\s*"https?:\/\/[^"]+"/.test(cfg) || !/supabaseAnonKey"\s*:\s*"[^"]+"/.test(cfg)) {
  fail('../www/config.js has no Supabase URL / anon key. Re-run `npm run build:mobile` with SUPABASE_URL and SUPABASE_ANON_KEY set.');
}

function newest(dir, skip) {
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip && skip(e.name)) continue;
    const p = path.join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p, skip) : fs.statSync(p).mtimeMs);
  }
  return t;
}
if (fs.existsSync(pub)) {
  const pubTime = newest(pub, (n) => n.startsWith('admin'));
  const wwwTime = newest(src);
  if (pubTime > wwwTime + 1000) {
    console.warn('[prepare-www] WARNING: files in public/ are newer than www/. If you changed the game, run `npm run build:mobile` first so the exe gets the changes.');
  }
}

fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log('[prepare-www] copied ../www -> electron/www');
