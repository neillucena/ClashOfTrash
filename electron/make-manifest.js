'use strict';
/* Builds the update feed the launcher reads: ../game-update/manifest.json + ../game-update/files/...
   It copies ../www (the static game build) and records a SHA-256 hash for every file.
   Commit and push ../game-update to GitHub (publish-update.bat does that) and players get the changes
   the next time they open the game: the launcher downloads only the files whose hash changed.
   Nothing here modifies ../www. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'www');
const out = path.join(__dirname, '..', 'game-update');
const filesOut = path.join(out, 'files');
const manifestFile = path.join(out, 'manifest.json');

function fail(msg) {
  console.error('\n[make-manifest] ' + msg + '\n');
  process.exit(1);
}

if (!fs.existsSync(path.join(src, 'index.html'))) {
  fail('../www/index.html not found. Generate it first from the project root (needs SUPABASE_URL and SUPABASE_ANON_KEY):\n  npm run build:mobile');
}
const cfgFile = path.join(src, 'config.js');
const cfg = fs.existsSync(cfgFile) ? fs.readFileSync(cfgFile, 'utf8') : '';
if (!/supabaseUrl"\s*:\s*"https?:\/\/[^"]+"/.test(cfg) || !/supabaseAnonKey"\s*:\s*"[^"]+"/.test(cfg)) {
  fail('../www/config.js has no Supabase URL / anon key. Re-run `npm run build:mobile` with SUPABASE_URL and SUPABASE_ANON_KEY set.');
}

function walk(dir, base) {
  const list = [];
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) list.push(...walk(dir, rel));
    else list.push(rel);
  }
  return list;
}

const files = {};
for (const rel of walk(src, '').sort()) {
  const buf = fs.readFileSync(path.join(src, ...rel.split('/')));
  files[rel] = { sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length };
}
const version = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 8);

// The game reads this file to know which version it is, and compares it with the feed to say "update available".
// It is not part of the version hash (it holds the version), but it is listed in the manifest so the launcher ships it.
const STAMP = 'update-stamp.json';
const stampBuf = Buffer.from(JSON.stringify({ version }) + '\n');
files[STAMP] = { sha256: crypto.createHash('sha256').update(stampBuf).digest('hex'), size: stampBuf.length };

// Title of the newest patch note (top entry of public/news.js): shown in the in-game "update available" notice.
let title = '';
try {
  const news = fs.readFileSync(path.join(src, 'news.js'), 'utf8');
  const m = /id:\s*'[^']*'[^]*?title:\s*'((?:[^'\\]|\\.)*)'/.exec(news);
  if (m) title = m[1].replace(/\\(.)/g, '$1');
} catch (e) { /* no news.js: the notice just has no title */ }

let previous = null;
try { previous = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch (e) { /* first run */ }
if (previous && previous.version === version && fs.existsSync(filesOut)) {
  console.log('[make-manifest] no changes since the last update (version ' + version + ').');
  process.exit(0);
}

fs.rmSync(filesOut, { recursive: true, force: true });
for (const rel of Object.keys(files)) {
  const dest = path.join(filesOut, ...rel.split('/'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (rel === STAMP) fs.writeFileSync(dest, stampBuf);
  else fs.copyFileSync(path.join(src, ...rel.split('/')), dest);
}
// Store the files byte-for-byte: without this, git on Windows can rewrite line endings and the hashes would not match.
fs.writeFileSync(path.join(out, '.gitattributes'), '* -text\n');
fs.writeFileSync(manifestFile, JSON.stringify({ version, title, files }, null, 1) + '\n');

const changed = previous
  ? Object.keys(files).filter((r) => !previous.files || !previous.files[r] || previous.files[r].sha256 !== files[r].sha256).length
  : Object.keys(files).length;
console.log('[make-manifest] version ' + version + ': ' + Object.keys(files).length + ' files, ' + changed + ' new or changed -> game-update/');
