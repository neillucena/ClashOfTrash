'use strict';
/* Builds ./www for Capacitor: a static copy of the game that runs inside the Android/iOS app.
   It starts server.js locally, saves the pages and API answers it produces (catalog, currency,
   config.js with your Supabase settings), then copies the art, sounds and fonts.
   Usage: SUPABASE_URL=... SUPABASE_ANON_KEY=... npm run build:mobile */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
const PORT = 3999;
const base = 'http://127.0.0.1:' + PORT;

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY first (Supabase > Project Settings > API).');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p) {
  const r = await fetch(base + p);
  if (!r.ok) throw new Error(p + ' -> HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
function save(rel, data) {
  const f = path.join(out, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data);
}

(async () => {
  fs.rmSync(out, { recursive: true, force: true });
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: root, stdio: 'inherit',
    env: Object.assign({}, process.env, { PORT: String(PORT), NODE_ENV: 'production' })
  });
  try {
    for (let i = 0; i < 40; i++) { try { await get('/healthz'); break; } catch (e) { await sleep(250); } }

    // pages (the admin panel is copied below like the other static files; it only works for admin accounts)
    // The preload hint points at the web server's /api/buildings, which does not exist in the app.
    const index = (await get('/index.html')).toString('utf8').replace(/^[ \t]*<link rel="preload" href="\/api\/buildings"[^>]*>\r?\n?/m, '');
    save('index.html', index);
    save('login.html', await get('/login.html'));
    // generated files the pages expect. The app's built-in web server only serves real files with an
    // extension (anything else gets index.html), so the API answers are saved as .json and this small
    // shim, added to the app's copy of config.js only, sends fetch('/api/x') to /api/x.json.
    const shim = '(function(){var f=window.fetch;window.fetch=function(u,o){' +
      'if(typeof u===\'string\'&&/^\\/api\\/[a-z]+$/.test(u))u+=\'.json\';return f.call(this,u,o)}})();\n';
    save('config.js', Buffer.concat([Buffer.from(shim), await get('/config.js')]));
    save('vendor/supabase.js', await get('/vendor/supabase.js'));
    save('api/buildings.json', await get('/api/buildings'));
    save('api/currency.json', await get('/api/currency'));
    save('api/config.json', await get('/api/config'));
  } finally {
    srv.kill();
  }

  // static files: same URL layout the server uses
  const copy = (from, to) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
  for (const f of fs.readdirSync(path.join(root, 'public'), { withFileTypes: true })) {
    if (f.name === 'index.html' || f.name === 'login.html') continue;
    copy('public/' + f.name, f.name);
  }
  copy('images/assets', 'images/assets');
  copy('images/buildings', 'images/buildings');
  console.log('Mobile build ready in ./www');
})().catch((e) => { console.error(e); process.exit(1); });
