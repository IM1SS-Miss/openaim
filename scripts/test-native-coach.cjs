'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createNativeCoach, summarizeNative } = require('../app/native-coach.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const { player, set, evidence } = require('./personal-coach-fixture.cjs');

function recording(code, hits = 3) {
  const doc = JSON.parse(set.scenes[code].doc);
  const result = { time: 40, shots: 10, hits, ticks: 2, endReason: 'cleared' };
  const run = { version: 1, shareCode: code, doc, result, events: [], rules: 2, agent: 'jett',
    inputs: [[0,0,0,0,8], [0,0,0,0,0]] };
  const ready = { type: 'ready', drill: code, map: doc.environment.map, settingsInvalid: [] };
  const message = { ...result, type: 'result', drill: code, configuredDuration: 60 };
  return { run, ready, message };
}

test('native run file must agree with host result, launch and counters, and can be consumed once', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-round-'));
  const code = set.items[0].shareCode;
  const file = path.join(dir, 'run-' + code + '-100.json');
  const { run, ready, message } = recording(code);
  fs.writeFileSync(file, JSON.stringify(run));
  t.after(() => { fs.unlinkSync(file); fs.rmdirSync(dir); });
  const host = createNativeCoach(dir, __filename);
  const report = { shareCode: code, watched: false, end: 'cleared', shots: 10, hits: 3, seconds: 40, eligible: true };
  host.load('a', code);
  host.event(ready);
  host.event({ ...message, runFile: file });
  assert.throws(() => host.verify('b', report));
  assert.throws(() => host.verify('a', { ...report, shots: 11 }));
  const verified = host.verify('a', report);
  assert.equal(verified.evidence.weapon, 'vandal');
  assert.ok(verified.evidence.nativeBuild);
  assert.equal(verified.eligible, true);
  assert.throws(() => host.verify('a', report));
  for (const patch of [{ watch: {} }, { hits: 0 }, { drill: 'wrong' }, { configuredDuration: 15 }]) {
    assert.equal(summarizeNative(run, { ...message, ...patch }, ready, code), null);
  }
  for (const event of [{ kind: 'equip', weapon: 'classic' }, { kind: 'timer', paused: true }]) {
    assert.equal(summarizeNative({ ...run, events: [event] }, message, ready, code).eligible, false);
  }
  assert.equal(summarizeNative(run, { ...message, unranked: true }, ready, code).eligible, false);
});

function finish(p, plan, hits) {
  const options = plan ? { planId: plan.id, index: plan.index } : {};
  const l = p.act('launch', options);
  const input = evidence(l);
  const { run, ready, message } = recording(input.shareCode, hits);
  const native = summarizeNative(run, message, ready, input.shareCode);
  native.evidence.nativeBuild = 'test-build';
  const result = resultFor(set, { ...input, ...native, engine: 'native' }, '1.6.2');
  return p.act('finish', { ...options, token: l.token, result });
}

test('native first shots reach coach reports and survive backup, incomplete samples are excluded', () => {
  const p = player();
  p.act('start');
  let view;
  for (let i = 0; i < 8; i++) {
    const l = p.act('launch', { engine: 'native' });
    const input = evidence(l);
    const { run, message, ready } = recording(input.shareCode);
    run.inputs = Array.from({length: 40}, (_, n) => [0,0,0,n % 4 === 0 ? 1 : 0,0]);
    run.result.ticks = 40;
    message.shotVersion = 1;
    message.shootingErrors = Array.from({length: 10}, (_, n) => ({
      tick: n * 4 + 2, speed: n < 4 ? 1 : 0, first: n < 4, hit: n >= 7,
      movement: 0, firing: .25, ...(n >= 7 ? { part: 'body', target: 1, born: 1 } : {}),
    }));
    const summary = summarizeNative(run, message, ready, input.shareCode);
    summary.evidence.nativeBuild = 'native-sample-test';
    const result = resultFor(set, { ...input, ...summary, engine: 'native' }, '1.6.2');
    assert.deepEqual(result.first, { version: 1, total: 4, moving: 4, hits: 0, movingHits: 0 });
    view = p.act('finish', { token: l.token, result });
    message.shootingErrors.pop();
    assert.equal(summarizeNative(run, message, ready, input.shareCode).evidence.first, undefined);
  }
  assert.ok(view.items[0].firstReview.suggestion);
  assert.equal(player(JSON.stringify(p.saved())).act('read').items[0].runs[0].first.moving, 4);
});

test('host capability routes native grid and jittered slots without rewriting the scene', async () => {
  const { nativeScene, webResult } = await import('../app/site/local/native-game-bridge.mjs');
  for (const kind of ['grid','jitter']) {
    const doc = require('../scenarios/native-' + kind + '-targets.json').scene.doc;
    assert.equal(nativeScene(doc, { type: 'ball' }, true), doc);
    if (kind === 'jitter') assert.equal(nativeScene(doc, {}, false), null);
  }
  const { summarize } = require('../app/round-evidence.js');
  const record = { id: 'a', shareCode: 'b' };
  const row = { tick: 26, movement: 1, firing: .25, first: true, hit: true, part: 'legs', speed: 3.368, target: 4, born: 1 };
  const msg = { shots: 1, hits: 1, shotVersion: 1, shootingErrors: [row] };
  const d = summarize(record, webResult(msg));
  assert.equal(d.rows[0].part, 'legs');
  assert.equal(d.rows[0].speed, 3.368);
  assert.equal(d.movement.rolling, 1);
  assert.equal(summarize(record, webResult({ ...msg, hits: 0 })).detailed, false);
});

test('native assessment, practice, restore and retest retain engine identity and isolate Web results', () => {
  const p = player();
  p.act('start');
  let v;
  for (let i = 0; i < 8; i++) v = finish(p, null, i < 4 ? 3 : 8);
  assert.equal(v.items[0].median, 30);
  assert.match(v.items[0].diagnosis.scope, /原生/);
  const plan = p.act('plan', { budgetMin: 1, tired: false }).plan;
  assert.equal(finish(p, plan, 6).plan.runs[0].value, 60);
  const backup = JSON.stringify(p.saved());
  assert.ok(p.saved().rounds.every(r => r.source === 'native' && r.snapshot.engine === 'native' && !r.first));
  const q = player(backup);
  q.act('start', { retest: true });
  for (let i = 0; i < 8; i++) v = finish(q, null, 6);
  assert.equal(v.items[0].delta, 30);
  const web = player(backup);
  web.act('start', { retest: true });
  const report = web.complete();
  assert.equal(report.items[0].delta, null);
  assert.match(report.items[0].issue, /条件不同/);
});

test('fixed and area workshop targets load natively while jittered slots and unsupported rules remain Web', async () => {
  const { nativeSceneSupported } = await import('../app/site/local/native-game-bridge.mjs');
  for (const kind of ['fixed', 'area']) {
    const doc = structuredClone(require('../scenarios/native-' + kind + '-targets.json').scene.doc);
    assert.ok(nativeSceneSupported(doc, { type: 'ball' }));
    assert.ok(nativeSceneSupported(doc, { workshop: { type: 'ball' } }));
    assert.equal(nativeSceneSupported({ ...doc, rules: { scoring: 'tracking' } }, { type: 'ball' }), false);
    doc.spawners[0].kind = 'slots';
    assert.equal(nativeSceneSupported(doc, { type: 'basic' }), false);
  }
});

test('native grid conversion preserves the source and rotates unique points, rejects unsupported pacing', async () => {
  const { nativeScene } = await import('../app/site/local/native-game-bridge.mjs');
  const doc = structuredClone(require('../scenarios/native-grid-targets.json').scene.doc);
  doc.spawners[0].rotationY = Math.PI / 2;
  const copy = structuredClone(doc);
  const output = nativeScene(doc, { type: 'ball' });
  assert.deepEqual(doc, copy);
  assert.equal(output.spawners.length, 0);
  const [d] = output.dispatchers;
  assert.equal(d.maxAlive, 3);
  assert.equal(d.order, 'random');
  assert.equal(new Set(d.routes.map(r => JSON.stringify(r.at))).size, 9);
  assert.ok(d.routes.every(r => r.point && Math.abs(r.at.x) < 1e-8));
  assert.equal(d.routes[0].at.z, 1.2);
  for (const patch of [{ minAngularGap: 4 }, { maxAlive: 9 }, { spawnDelay: [0,1] }, { rows: 1e9 }]) {
    const bad = structuredClone(doc);
    Object.assign(bad.spawners[0], patch);
    assert.equal(nativeScene(bad, { type: 'ball' }), null);
  }
  const cycle = require('../scenarios/native-slots-targets.json').scene.doc;
  assert.deepEqual(nativeScene(cycle, {}).dispatchers[0].routes.map(r => r.at.x), [-2,-1,0,1,2]);
});

test('native evidence checks shot ticks and both error components without inventing individual hits', async () => {
  const { webResult } = await import('../app/site/local/native-game-bridge.mjs');
  const { summarize } = require('../app/round-evidence.js');
  const record = { id: 'r', shareCode: 'c', sceneHash: 'h' };
  const msg = { shots: 2, hits: 1, replay: { shots: [26,64] }, shootingErrors: [
    { tick: 26, movement: 0, firing: 0.25 }, { tick: 64, movement: 1.5, firing: 0.5 }] };
  const check = m => summarize(record, webResult(m));
  const result = check(msg);
  assert.equal(result.valid, true);
  assert.deepEqual(result.rows.map(r => r.spread), [0.25, 2]);
  assert.equal(result.rows[0].hit, undefined);
  assert.equal(result.movement, undefined);
  assert.equal(check({ ...msg, watch: {} }), null);
  for (const patch of [{ shots: 1 }, { hits: 3 }, { replay: { shots: [26,65] } },
    { shootingErrors: [msg.shootingErrors[0], { tick: 64, movement: -1, firing: 2 }] }]) {
    assert.equal(check({ ...msg, ...patch }).valid, false);
  }
});

test('coach bridge passes the bound token, ignores saved loadout and hands death back despite auto-restart', async t => {
  const { createNativeGame, nativeEngineWanted } = await import('../app/site/local/native-game-bridge.mjs');
  let listener, request, completed, restarts = 0;
  const code = set.items[0].shareCode;
  const api = {
    onEvent(fn) { listener = fn; return () => {}; },
    async load(doc, brief, storage) {
      request = { doc, brief, storage };
      listener({ type: 'ready', drill: code });
      return { ok: true };
    },
    start() {}, replay() { restarts++; },
  };
  const storage = new Map([['aim-3d-engine-v1', 'native'], ['al-workshop-loadout-v1', 'custom']]);
  const globals = {
    window: { __aimDesktop: { native: api } },
    document: { createElement: () => ({ style: {}, remove() {}, removeAttribute() {} }),
      documentElement: { dataset: {} } },
    localStorage: { getItem: k => storage.get(k), length: storage.size, key: i => [...storage.keys()][i] },
    __aimCoachRun: { nativeToken: 'active' }, __aimSceneBrief: () => ({ shareCode: code, type: 'aim' }),
    requestAnimationFrame: () => {},
  };
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const k of [...Object.keys(globals), '__aimWatchedRound', '__aimDrillLock', '__aimDrillPreparation']) delete globalThis[k];
  });
  assert.ok(nativeEngineWanted());
  const game = createNativeGame({ appendChild() {} }, {}, { onRoundComplete: c => { completed = c; } }, {},
    () => assert.fail('unexpected fallback'));
  game.engine.loadScene(JSON.parse(set.scenes[code].doc));
  await game.engine.prepareScenario();
  assert.equal(request.brief.coachToken, 'active');
  assert.equal(request.storage['al-workshop-loadout-v1'], undefined);
  assert.equal(storage.get('al-workshop-loadout-v1'), 'custom');
  await game.engine.start();
  listener({ type: 'result', drill: code, playerDied: true, shots: 10, hits: 5, time: 22 });
  assert.equal(restarts, 0);
  assert.equal(completed.native, true);
  assert.equal(completed.hits, 5);
  game.dispose();
});
