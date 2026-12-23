'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const root = path.resolve(__dirname, '../app');

async function check() {
  const { app, BrowserWindow, shell } = require('electron');
  const opened = [];
  shell.openExternal = async url => { opened.push(url); };
  const from = process.argv.includes('--built') ? path.join(root, 'dist-aim/resources/app') : root;
  const profile = fs.mkdtempSync(path.join(app.getPath('temp'), 'openvaim-lab-'));
  app.setPath('userData', profile);
  await app.whenReady();
  await require(path.join(from, 'aim-lab/window.cjs')).openLab(undefined, false);
  const [win] = BrowserWindow.getAllWindows();
  if (process.argv.includes('--preview')) win.showInactive();
  const js = code => win.webContents.executeJavaScript(code);
  async function waitFor(code) {
    for (let i = 0; i < 80; i++) {
      if (await js(code)) return;
      await delay(50);
    }
    throw Error('Timed out: ' + code);
  }
  await waitFor("document.querySelector('#results button') !== null");
  if (process.argv.includes('--preview')) {
    const frame = await win.webContents.capturePage();
    fs.writeFileSync(path.resolve(root, '../test-data/aim-preview.png'), frame.toPNG());
  }
  await waitFor("document.querySelectorAll('#clips optgroup option').length===24");
  await js("document.querySelector('#clips').selectedIndex=1;document.querySelector('#clips').dispatchEvent(new Event('change'))");
  await waitFor("document.querySelector('.clip-note')?.innerText.includes('HEADHUNTER')");
  assert.ok(await js("document.querySelector('#results button').textContent.includes('联网回看')"));
  assert.equal(opened.length,0);
  await js("document.querySelector('#results button').click()");
  await delay(100);
  assert.deepEqual(opened,[require(path.join(from,'cn-knowledge.cjs')).replay('scopeEntry')]);
  if (process.argv.includes('--preview')) {
    await delay(300);
    const frame = await win.webContents.capturePage();
    fs.writeFileSync(path.resolve(root, '../test-data/aim-video.png'), frame.toPNG());
  }
  await js("document.querySelector('#examples button:nth-child(3)').click()");
  await waitFor("document.querySelector('#results').innerText.includes('逐角')");
  assert.equal(await js("document.querySelectorAll('#results button').length"), 0);
  await js("document.querySelector('#examples button:nth-child(2)').click()");
  await waitFor("document.querySelector('#results button')?.innerText.includes('停步')");
  await js("document.querySelector('#results button').click()");
  assert.match(await js("document.querySelector('h1').innerText"), /停步/);
  await js("document.querySelector('#retest').click()");
  assert.ok(await js("document.querySelector('aside').hidden"));
  await js("document.querySelector('#cancel').click()");
  assert.equal(await js("document.querySelector('#history').children.length"), 0);
  await js(`document.querySelector('[data-mode=switch]').click();
    document.querySelector('#start').click();
    const canvas = document.querySelector('canvas'), box = canvas.getBoundingClientRect();
    for (let i=0; i<16; i++) canvas.dispatchEvent(new PointerEvent('pointerdown', {
      clientX: box.left + (i ? 0 : 175 * box.width / 800),
      clientY: box.top + (i ? 0 : 205 * box.height / 440)
    }));`);
  assert.match(await js("document.querySelector('#history').innerText"), /1\/16/);
  await waitFor("document.querySelector('.evidence')?.innerText.includes('1/16')");
  await js("document.querySelector('#personal').click()");
  await waitFor("document.querySelector('#results button')?.innerText.includes('采用建议')");
  await js("document.querySelector('#results button').click()");
  await js(`(async()=>{
    const {createRound}=await import('./round.mjs');
    const targets=createRound('switch',false,false);
    for (let i=0;i<16;i++) {
      const t=targets.target();
      await new Promise(resolve=>setTimeout(resolve,25+i*3));
      canvas.dispatchEvent(new PointerEvent('pointerdown',{
        clientX:box.left+(t.x+Math.cos(i)*i*2.2)*box.width/800,
        clientY:box.top+(t.y+Math.sin(i)*i*2.2)*box.height/440
      }));
      targets.click(t, i+1);
    }
  })()`);
  assert.equal(await js("document.querySelector('#start').innerText"), '开始计划复测');
  await waitFor("document.querySelectorAll('#history button').length===2");
  await js("document.querySelector('#history button').click()");
  await waitFor("document.querySelectorAll('#detail tbody tr').length===16");
  assert.match(await js("document.querySelector('#totals').textContent"), /2 轮/);
  if (process.argv.includes('--preview')) {
    await delay(240);
    const frame = await win.webContents.capturePage();
    fs.writeFileSync(path.resolve(root, '../test-data/aim-archive.png'), frame.toPNG());
  }
  await js("document.querySelector('#back').click()");
  await delay(100);
  await js("document.querySelector('#start').click()");
  assert.ok(await js("document.querySelector('aside').hidden"));
  await js("document.querySelector('#cancel').click()");
  console.log('PASS offline retrieval, mode selection, retest, cancellation and 16 clicks', from);
  app.exit(0);
}

if (process.versions.electron) {
  check().catch(error => { console.error(error); require('electron').app.exit(1); });
} else {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(require(path.join(root, 'node_modules/electron')), [__filename, ...process.argv.slice(2)],
    { windowsHide: true, env, stdio: 'inherit', timeout: 30000 });
  if (r.error) throw r.error;
  process.exitCode = r.status ?? 1;
}
