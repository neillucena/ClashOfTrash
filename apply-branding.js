// Run from the project root: node apply-branding.js
const fs = require('fs');
const path = require('path');
const NAME = 'Clash of Trash';
const res = 'android/app/src/main/res';
const strings = `${res}/values/strings.xml`;
const config = 'capacitor.config.json';

for (const f of [strings, config, 'branding/res']) {
  if (!fs.existsSync(f)) { console.error('Missing: ' + f + ' (nothing was changed)'); process.exit(1); }
}
const cfg = JSON.parse(fs.readFileSync(config, 'utf8'));

// back up originals once
if (!fs.existsSync('branding-backup')) {
  fs.cpSync(res, 'branding-backup/res', { recursive: true });
  fs.copyFileSync(config, 'branding-backup/' + config);
}

fs.cpSync('branding/res', res, { recursive: true });
const xml = fs.readFileSync(strings, 'utf8')
  .replace(/(<string name="(?:app_name|title_activity_main)">)[^<]*(<\/string>)/g, `$1${NAME}$2`);
fs.writeFileSync(strings, xml);
cfg.appName = NAME;
fs.writeFileSync(config, JSON.stringify(cfg, null, 2) + '\n');
console.log('Done. Now run: npx cap sync android');
