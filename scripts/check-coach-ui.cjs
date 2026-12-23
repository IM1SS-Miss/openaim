/* Opt-in Electron smoke test. Runs the actual lobby and coach IPC with a new,
   disposable profile and stops before starting a game or signing in. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { player, evidence, set } = require('./personal-coach-fixture.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const main = path.resolve(__dirname, '../app/main.js');
const lang = process.argv.includes('--en') ? 'en' : 'zh';
const shots = process.argv.includes('--screenshots') ? path.resolve(__dirname, '../test-data/coach-ui', lang) : null;

async function runIsolated() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openvaim-coach-'));
  const env = { ...process.env, OPENVAIM_COACH_TEST: tmp };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  delete env.AIM_NATIVE_ROOT;
  delete env.AIM_TRUE_STRETCH;
  env.AIM_NATIVE_EXE = path.join(tmp, 'unused.exe');
  try {
    const server = net.createServer();
    const port = await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const free = server.address().port;
        server.close(() => resolve(free));
      });
    });
    const electron = Module.createRequire(main)('electron');
    const child = spawnSync(electron, [__filename, ...process.argv.slice(2), '--port=' + port], {
      env, stdio: 'inherit', timeout: 100000, windowsHide: true,
    });
    if (child.error) throw child.error;
    assert.equal(child.status, 0, 'Electron UI check failed');
  } finally {
    // Only the directory created above, never the normal source or installed profile.
    const target = fs.realpathSync(tmp);
    assert.ok(path.dirname(target) === fs.realpathSync(os.tmpdir()) && path.basename(target).startsWith('openvaim-coach-'));
    fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
}

function sampleHistory() {
  const p = player();
  p.act('start');
  p.complete(i => ({ shots: 30, hits: i < 4 ? 10 + i : 20 }));
  const data = p.saved();
  const offset = Date.now() - 3600000;
  for (const a of data.assessments) a.startedAt += offset;
  for (const r of data.rounds) r.createdAt += offset;
  return JSON.stringify(data);
}

async function checks(win) {
  const wc = win.webContents;
  const js = source => wc.executeJavaScript(source);
  const find = sel => 'document.querySelector(' + JSON.stringify(sel) + ')';
  async function until(source, message = source, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await js('Boolean(' + source + ')')) return;
      await wait(75);
    }
    throw new Error('Timed out waiting for ' + message);
  }
  const readyHome = step => until(find('.ov-home:not([hidden]):not([aria-busy])[data-step="' + step + '"] .ov-main:not(:disabled)'));
  async function click(sel) {
    await until(find(sel) + '?.getClientRects().length', sel);
    await js(find(sel) + '.click()');
    await wait(75);
  }
  const key = name => js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:" + JSON.stringify(name) + '}))');
  async function capture(name) {
    if (!shots) return;
    await js('document.fonts.ready.then(() => true)');
    // Hidden windows can retain the splash or a previous size after the DOM is ready.
    // Wait for the actual accent button to reach the compositor before saving home shots.
    const homeShot = name.startsWith('home-') || ['training-plan', 'recap', 'recommendation'].includes(name);
    const dialogShot = ['assessment', 'plan-builder', 'report', 'recovery'].includes(name);
    const anchor = homeShot ? '.ov-home .ov-main' : dialogShot ? 'dialog[open]' : null;
    const point = anchor && await js("(() => { const b = " + find(anchor) + ".getBoundingClientRect(); " +
      "return { x: Math.floor(b.left + b.width / 2), y: Math.floor(b.top + 1), " +
      "w: innerWidth, h: innerHeight }; })()");
    const end = Date.now() + 6500;
    do {
      await wait(220);
      const img = await wc.capturePage(undefined, { stayHidden: true, stayAwake: true });
      if (point) {
        const size = img.getSize();
        if (size.width !== point.w || size.height !== point.h) continue;
        const [blue, green, red] = img.crop({ x: point.x, y: point.y, width: 1, height: 1 }).toBitmap();
        if (red < 200 || green > 155 || blue > 165) continue;
      } else {
        await wait(180);
        const frame = await wc.capturePage(undefined, { stayHidden: true, stayAwake: true });
        fs.writeFileSync(path.join(shots, name + '.png'), frame.toPNG());
        return;
      }
      fs.writeFileSync(path.join(shots, name + '.png'), img.toPNG());
      return;
    } while (Date.now() < end);
    throw new Error('The expected interface was still covered in ' + name);
  }
  async function reload() {
    const loaded = new Promise(resolve => wc.once('did-finish-load', resolve));
    wc.reload();
    await loaded;
    await until("window.__aimLobby?.ready() && !document.querySelector('.es-startup')");
    await wait(180);
  }
  const coachKey = 'personal-coach-v1';
  const put = raw => js('localStorage.setItem(' + JSON.stringify(coachKey) + ',' + JSON.stringify(raw) + ')');
  const stored = () => js("localStorage.getItem('personal-coach-v1')");
  const coach = () => js('window.__aimCoach.snapshot()');
  const pickText = async (scope, label) => {
    await js('Array.from(document.querySelectorAll(' + JSON.stringify(scope + ' button') +
      ')).find(b => b.textContent === ' + JSON.stringify(label) + ')?.click()');
    await wait(110);
  };

  await js("localStorage.setItem('aim-ui-lang'," + JSON.stringify(lang) + ')');
  await reload();
  await readyHome('initial');
  if (process.argv.includes('--workshop')) {
    await require('./check-workshop-ui.cjs').checkWorkshop({ js, find, until, click, capture, win, reload, pickText });
    return;
  }
  assert.equal(await stored(), null);
  assert.equal(await js("document.querySelectorAll('.valorant-import-shade,.es-discord-dock').length"), 0);
  assert.equal(await js(find('.ov-coach-tab') + '.textContent'), lang === 'zh' ? '个人教练' : 'Coach');
  assert.equal(await js(find('.ov-player') + '.naturalWidth > 0'), true);
  assert.equal(await js("document.querySelectorAll('.ov-routine').length"), 2);
  assert.equal(await js("document.querySelectorAll('.ov-day.today').length"), 1);
  assert.equal(await js("document.querySelectorAll('.ov-day.trained').length"), 0);
  for (const [width, height] of [[1440,900],[1280,720],[1024,768],[480,800],[2090,1440],[1920,1080]]) {
    win.setContentSize(width, height);
    await until('innerWidth === ' + width + ' && innerHeight === ' + height, width + ' x ' + height);
    const bounds = await js("({nav:document.querySelector('.hall-topnav').offsetHeight, home:document.querySelector('.ov-home').getBoundingClientRect().top, " +
      "inner:document.querySelector('.ov-home-inner').getBoundingClientRect().bottom, " +
      "overflow:document.querySelector('.ov-home').scrollWidth-document.querySelector('.ov-home').clientWidth," +
      "current:document.querySelectorAll('.hall-tabs [aria-current=page]').length})");
    assert.equal(bounds.nav, 64);
    assert.equal(bounds.home, bounds.nav);
    assert.equal(bounds.overflow, 0);
    assert.equal(bounds.current, 1);
    if (width >= 1024) assert.ok(bounds.inner <= height + 1, 'Home controls fit at ' + width);
    await capture('home-' + width);
  }
  console.log('PASS ' + lang + ' home, artwork, fresh profile and six sizes');
  win.setContentSize(1440, 900);
  await until('innerWidth === 1440');
  await click('.ov-home [data-ov=lab]');
  for (let i = 0; i < 60 && !win.getChildWindows().some(w => w.webContents.getURL().includes('aim-lab')); i++) await wait(50);
  const lab = win.getChildWindows().find(w => w.webContents.getURL().includes('aim-lab'));
  assert.ok(lab, 'Aim practice opened from coach home');
  if (lab.webContents.isLoading()) await new Promise(resolve => lab.webContents.once('did-finish-load', resolve));
  assert.equal(await lab.webContents.executeJavaScript("document.querySelectorAll('#modes button').length"), 4);
  lab.close();
  console.log('PASS aim practice from coach home');
  await click('.ov-home [data-ov=free]');
  await until(find('.es-ml.is-fan .es-ml-band.on'));
  await capture('map-picker');
  await key('ArrowRight');
  assert.ok(await js("document.activeElement === document.querySelectorAll('.es-ml-band')[1]"));
  await key('ArrowDown');
  assert.ok(await js("document.activeElement === document.querySelectorAll('.es-ml-band')[5]"));
  await key('Escape');
  assert.ok(await js("document.activeElement === document.querySelector('.es-ml-banner')"));
  await until(find('.es-ml-plan > svg'));
  await capture('free-training');
  const composition = await js(`(() => {
    const field = document.querySelector('.es-ml-search input');
    field.focus();
    const selected = document.querySelector('.es-ml-row.on')?.dataset.val;
    let launches = 0;
    const block = e => { launches++; e.preventDefault(); e.stopImmediatePropagation(); };
    document.querySelector('.es-ml-go').addEventListener('click', block, true);
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    const allowed = ['ArrowDown', 'Enter', 'Escape'].map(key => field.dispatchEvent(
      new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true, cancelable: true })));
    field.dispatchEvent(new CompositionEvent('compositionend', { data: '训练', bubbles: true }));
    allowed.push(field.dispatchEvent(new KeyboardEvent('keydown',
      { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true })));
    document.querySelector('.es-ml-go').removeEventListener('click', block, true);
    return { allowed, launches, focus: document.activeElement === field,
      same: selected === document.querySelector('.es-ml-row.on')?.dataset.val };
  })()`);
  assert.deepEqual(composition, { allowed: [true, true, true, true], launches: 0, focus: true, same: true });
  console.log('PASS composition keystrokes stay in the search field');
  await js("const field=document.querySelector('.es-ml-search input');field.focus();field.value='__no_matching_drill__';field.dispatchEvent(new Event('input',{bubbles:true}));");
  await until(find('.es-ml-reset'));
  await key('Enter');
  assert.ok(await js("!document.querySelector('.es-ml-go,.al-wkload,.al-aimlab-root')"));
  await click('.es-ml-reset');
  await until(find('.es-ml-go'));
  await click('.ov-coach-tab');
  await readyHome('initial');
  await click('.ov-home [data-ov=lists]');
  await until(find('.es-ml.is-pl .es-pl-first'));
  await capture('playlists');
  await click('.ov-coach-tab');
  await readyHome('initial');
  await click('.ov-home [data-ov=scenes]');
  await until(find('#scene-library[open] .scene-tile'));
  await capture('library');
  await click('.scene-tile');
  await until(find('#scene-library .scene-detail'));
  await js("document.querySelector('#scene-library').close()");
  await click('.ov-home [data-ov=history]');
  await until("!document.documentElement.classList.contains('ov-home-open')");
  await click('.ov-coach-tab');
  await readyHome('initial');
  await click('.es-tools-btn');
  await until(find('.es-tools-menu:not([hidden])'));
  assert.equal(await js("Array.from(document.querySelectorAll('.es-tools-menu button')).some(b => b.textContent.includes('VALORANT'))"), true);
  await click('.es-tools-btn');
  console.log('PASS navigation, keyboard picker, empty search, playlists, library and tools');

  await click('.ov-home .ov-ghost');
  await until(find('#aim-coach[open] .coach-assessment-scenes'));
  await capture('assessment');
  assert.equal(await js(find('#aim-coach .primary') + '.textContent'), lang === 'zh' ? '开始初测' : 'Start assessment');
  await click('[data-coach-page=report]');
  await until(find('.coach-empty'));
  await click('[data-coach-page=data]');
  await until(find('.coach-data[open]'));
  await click('.coach-close');
  await readyHome('initial');
  await click('.ov-home .ov-main');
  await until(find('#aim-coach[open] .coach-up-next'));
  await pickText('.coach-actions', lang === 'zh' ? '暂停评估' : 'Pause assessment');
  await until("window.__aimCoach.snapshot().state === 'paused'");
  await click('.coach-close');
  await reload();
  await readyHome('paused');
  await click('.ov-home .ov-main');
  await until(find('#aim-coach[open] .coach-up-next'));
  assert.equal((await coach()).progress, 0);
  await click('.coach-close');
  await readyHome('active');
  console.log('PASS assessment creation, pause, reload, resume and report tabs');

  const raw = sampleHistory();
  await put(raw);
  await js('window.__aimCoach.read()');
  await readyHome('plan');
  assert.equal(await stored(), raw, 'Opening the coach does not rewrite records');
  await capture('recommendation');
  if (process.argv.includes('--analysis')) {
    await require('./check-coach-analysis.cjs').checkAnalysis({ js, find, until, click, capture, stored, win, reload, readyHome });
    if (process.argv.includes('--only')) return;
  }
  await click('.ov-home .ov-main');
  await until(find('#ov-plan-builder[open]'));
  await capture('plan-builder');
  assert.ok((await js(find('.ov-estimate') + '.textContent')).includes('3'));
  await click('#ov-plan-builder input');
  assert.ok((await js(find('.ov-estimate') + '.textContent')).includes('2'));
  await click('#ov-plan-builder input');
  await click('#ov-plan-builder .ov-main');
  await readyHome('practice');
  assert.equal((await coach()).plan.rounds, 3);
  await capture('training-plan');
  await click('.ov-home .ov-ghost');
  await until(find('#aim-coach .coach-plan'));
  await pickText('#aim-coach .plan-actions', lang === 'zh' ? '跳过本轮' : 'Skip round');
  await until('window.__aimCoach.snapshot().plan.index === 1');
  await click('.coach-close');
  await reload();
  await readyHome('practice');
  assert.equal(await js("document.querySelectorAll('.ov-round.is-skipped').length"), 1);
  assert.equal(await js("document.querySelectorAll('.ov-round.is-done').length"), 0);
  const plan = (await coach()).plan;
  const loaded = player(await stored());
  const pending = loaded.act('launch', { planId: plan.id, index: plan.index });
  await put(JSON.stringify(loaded.saved()));
  await reload();
  await readyHome('practice');
  assert.equal((await coach()).plan.interrupted, 1);
  assert.equal((await coach()).plan.index, pending.index);
  const resumed = player(await stored());
  for (let index = plan.index; index < plan.rounds; index++) {
    const round = resumed.act('launch', { planId: plan.id, index });
    const result = resultFor(set, { ...evidence(round), seconds: 47 }, '1.6.2');
    resumed.act('finish', { token: round.token, planId: plan.id, index, result });
  }
  await put(JSON.stringify(resumed.saved()));
  await js('window.__aimCoach.read()');
  await until(find('.ov-home .ov-recap'));
  assert.ok((await js(find('.ov-recap') + '.textContent')).includes('2/3'));
  assert.equal((await coach()).plan.playedSec, 94);
  await capture('recap');
  await click('.ov-home [data-ov=recap]');
  await until(find('.coach-plan'));
  await click('[data-coach-page=report]');
  await until(find('#aim-coach .cards article'));
  await capture('report');
  await click('.coach-close');
  console.log('PASS generated plan, fatigue estimate, skip, interruption, resume and recap');
  console.log('Checking intentionally invalid JSON. Two rejected reads are expected.');
  await put('{invalid');
  await reload();
  await readyHome('error');
  await click('.ov-home .ov-main');
  await until(find('#aim-coach .coach-data[open]'));
  assert.equal(await stored(), '{invalid');
  await capture('recovery');
  console.log('PASS damaged records retained and recovery controls available');
}

function runElectron() {
  const { app, dialog } = require('electron');
  const tmp = process.env.OPENVAIM_COACH_TEST;
  assert.ok(tmp && path.dirname(tmp) === os.tmpdir() && path.basename(tmp).startsWith('openvaim-coach-'));
  fs.mkdirSync(path.join(tmp, 'AimTrainer'));
  fs.writeFileSync(path.join(tmp, 'AimTrainer/shell-settings.json'), JSON.stringify({ discordStatus: false, displayMode: 2 }));
  if (shots) fs.mkdirSync(shots, { recursive: true });
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  const fail = err => { console.error(err); app.exit(1); };
  dialog.showErrorBox = (title, message) => fail(new Error(title + ' ' + message));
  app.on('browser-window-created', (_, win) => {
    win.show = win.maximize = win.setFullScreen = () => {};
    win.setContentSize(1440, 900);
    let checking = false;
    win.webContents.on('did-finish-load', () => {
      if (checking || !new URL(win.webContents.getURL()).pathname.startsWith('/aim')) return;
      checking = true;
      checks(win).then(() => app.exit(0), fail);
    });
  });
  setTimeout(() => fail(new Error('UI test timeout')), 90000).unref();
  // Match the project's worker test launcher. Require the exact profile assignment so a
  // future edit to main.js fails this test before it could open real player data.
  const source = fs.readFileSync(main, 'utf8');
  const key = 'process.env.AIM_PROFILE = path.join(TEST_ROOT, "test-data");';
  assert.equal(source.split(key).length, 2);
  const test = new Module(main, module);
  test.filename = main;
  test.paths = Module._nodeModulePaths(path.dirname(main));
  test._compile(source.replace(key, () => 'process.env.AIM_PROFILE = ' + JSON.stringify(tmp) + ';'), main);
}
if (process.versions.electron) runElectron();
else runIsolated().catch(err => { console.error(err); process.exitCode = 1; });
