'use strict';
// Ship only the offline practice app and its reference library, using the installed runtime.
const fs = require('node:fs');
const path = require('node:path');
const app = path.resolve(__dirname, '../app');
const runtime = path.join(app, 'node_modules/electron/dist');
if (process.platform !== 'win32' || !fs.existsSync(path.join(runtime, 'electron.exe'))) {
  throw Error('Run npm ci in app on Windows first.');
}
const out = path.join(app, 'dist-aim');
const target = path.join(out, 'resources/app');
fs.cpSync(runtime, out, { recursive: true, filter: file => path.basename(file) !== 'default_app.asar' });
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'openVaim-Aim.exe'));
fs.mkdirSync(path.join(target, 'aim-lab'), { recursive: true });
for (const name of ['main.cjs', 'window.cjs', 'preload.cjs', 'index.html', 'style.css', 'ui.mjs', 'round.mjs', 'knowledge.json', 'advice.cjs',
  'shot-analysis.cjs', 'profile-store.cjs', 'archive.mjs', 'review-manifest.json', 'pov-analysis.cjs', 'pov-manifest.json']) {
  fs.copyFileSync(path.join(app, 'aim-lab', name), path.join(target, 'aim-lab', name));
}
const pkg = require('../app/aim-lab/package.json');
fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ ...pkg, main: 'aim-lab/main.cjs' }));
fs.copyFileSync(path.join(app, 'cn-knowledge.cjs'), path.join(target, 'cn-knowledge.cjs'));
fs.copyFileSync(path.join(app, '../LICENSE'), path.join(target, 'LICENSE'));
console.log(path.join(out, 'openVaim-Aim.exe'));
