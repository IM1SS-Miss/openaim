
'use strict';
// Reuse the published maps and model packs for this version. A separate app ID
// keeps this build from replacing the upstream installer or its uninstall entry.
const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const app = path.join(root, 'app');
const requireApp = createRequire(path.join(app, 'package.json'));
const pkg = requireApp('./package.json');
const { build, Platform, Arch } = requireApp('electron-builder');
const { parseManifest } = requireApp('./patch-update');
const content = 'unkwsr/open-aim';
const repository = 'guigui0135/openaim';
const client = path.join(root, 'native', 'build', 'release', 'apps', 'client');

async function main() {
  if (process.platform !== 'win32' || !fs.existsSync(path.join(client, 'aimval-engine.exe'))) {
    throw Error('Build the Windows x64 client with Build openVaim Engine.bat first.');
  }
  const manifest = process.argv[2] || path.join(os.tmpdir(), 'openvaim-content-' + crypto.randomUUID() + '.json');
  if (!process.argv[2]) {
    const response = await fetch('https://github.com/' + content + '/releases/download/v' + pkg.version + '/openVaim-manifest.json');
    if (!response.ok) throw Error('Content manifest HTTP ' + response.status);
    fs.writeFileSync(manifest, Buffer.from(await response.arrayBuffer()), { flag: 'wx' });
  }
  const published = parseManifest(JSON.parse(fs.readFileSync(manifest, 'utf8')), pkg.version);
  if (!published.files.some(f => f.path === 'native/assets-local/content/maps/triad.pack')) throw Error('Missing native map in manifest');
  const run = (name, ...args) => execFileSync(process.execPath, [path.join(__dirname, name), ...args], { cwd: root, stdio: 'inherit' });
  run('build-scenarios.mjs');
  run('ci-content.mjs', '--manifest', path.resolve(manifest));
  if (!process.argv[2]) fs.unlinkSync(manifest);
  run('copy-vc-runtime.mjs');
  const config = structuredClone(pkg.build);
  config.appId = 'com.guigui0135.openaim.coach';
  config.productName = 'openVaim Coach';
  config.extraMetadata = { ...config.extraMetadata, productName: config.productName, openVaimContentRepository: content, openVaimReleaseRepository: repository };
  config.extraResources.find(r => r.from.includes('native-push')).from = '../native/build/release/apps/client';
  config.directories.output = 'dist-coach-workshop';
  config.electronDist = path.join(app, 'node_modules', 'electron', 'dist');
  config.nsis = { ...config.nsis, include: null, shortcutName: config.productName, artifactName: 'openVaim-Coach-Setup.exe' };
  config.win.target = ['nsis'];
  config.toolsets = { winCodeSign: '1.1.0', nsis: '1.2.1' };
  config.extends = null;
  // A config object would merge in the default sibling native-push engine.
  // Load the complete fork config from a file so that only this build ships.
  const configFile = path.join(os.tmpdir(), 'openvaim-coach-' + crypto.randomUUID() + '.json');
  fs.writeFileSync(configFile, JSON.stringify(config), { flag: 'wx' });
  try {
    await build({ projectDir: app, targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64), config: configFile, publish: 'never' });
  } finally {
    fs.unlinkSync(configFile);
  }
  const packaged = path.join(app, config.directories.output, 'win-unpacked', 'resources', 'native', 'aimval-engine.exe');
  if (!fs.readFileSync(packaged).equals(fs.readFileSync(path.join(client, 'aimval-engine.exe')))) {
    throw Error('Packaged engine does not match the local release build.');
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
