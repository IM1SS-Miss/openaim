'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const model = require('../app/coach-home-model.js');
const { player, set } = require('./personal-coach-fixture.cjs');
const { createSession } = require('../app/personal-coach-assessment.cjs');
const { catalog, practice } = require('../app/personal-coach-scenes.cjs');

function completed(fn = () => ({ hits: 2 })) {
  const p = player();
  p.act('start');
  p.complete(fn);
  return p;
}

test('the home names only the two locally reviewed assessment scenes', () => {
  assert.deepEqual(model.abilities.map(x => [x.id, x.map, x.code]),
    catalog.filter(x => x.reviewed).map(x => [x.ability, x.mapId, x.shareCode]));
  for (const a of model.abilities) assert.equal(a.practiceMap, practice.find(x => x.ability === a.id).mapId);
  assert.equal(Object.isFrozen(model), true);
  assert.equal(Object.isFrozen(model.abilities), true);
});

test('a new player gets an assessment, without invented scores or a generated plan', () => {
  const view = player().act('read');
  const before = JSON.stringify(view);
  assert.equal(model.task(null).kind, 'loading');
  assert.equal(model.task(view).action, 'start');
  assert.equal(model.task(view).map, 'triad');
  assert.deepEqual(model.assessmentRows(view).map(i => [i.progress, i.total, i.status]),
    [[0, 4, 'pending'], [0, 4, 'pending']]);
  assert.deepEqual(model.metrics(view).map(i => i.value), [null, null]);
  assert.equal(view.plan, undefined);
  assert.equal(JSON.stringify(view), before);
});

test('every assessment round selects the correct skill and preserves the warm-up phase', () => {
  const p = player();
  p.act('start');
  for (let index = 0; index < 8; index++) {
    const view = p.act('read');
    const t = model.task(view), rows = model.assessmentRows(view);
    assert.equal(t.action, 'launch');
    assert.equal(t.progress, index);
    assert.equal(t.total, 8);
    assert.equal(t.map, index < 4 ? 'triad' : 'juliett');
    assert.equal(t.next.phase, index % 4 === 0 ? 'warmup' : 'scored');
    assert.equal(rows[Math.floor(index / 4)].status, 'current');
    assert.equal(rows[0].progress, Math.min(4, index));
    assert.equal(rows[1].progress, Math.max(0, index - 4));
    p.round();
  }
});

test('paused assessments resume at the same round after a restart', () => {
  const p = player();
  p.act('start');
  p.round();
  p.act('pause');
  const reopened = player(JSON.stringify(p.saved()));
  const t = model.task(reopened.act('read'));
  assert.equal(t.action, 'resume');
  assert.equal(t.progress, 1);
  assert.equal(t.map, 'triad');
  reopened.act('resume');
  assert.equal(model.task(reopened.act('read')).action, 'launch');
});

test('completed assessments expose the actual recommendation and its practice map', () => {
  const p = completed();
  const v = p.act('read'), t = model.task(v);
  assert.equal(t.action, 'plan');
  assert.equal(t.map, v.recommendation.scene.mapId);
  assert.equal(t.map, 'bonsai');
  assert.deepEqual(model.metrics(v).map(m => m.value), [20, 20]);
  assert.equal(model.metrics(v).some(m => m.provisional), false);
});

test('lack of repeated evidence offers a retest and never fabricates a corrective plan', () => {
  const v = completed(() => ({ hits: 8 })).act('read');
  assert.equal(v.recommendation.scene, undefined);
  assert.equal(model.task(v).action, 'start');
  assert.deepEqual(model.task(v).extra, { retest: true });
  assert.equal(v.plan, undefined);
});

test('the home distinguishes an invalid assessment, missing results, and a real zero', () => {
  const bad = completed(() => ({ shots: 0, hits: 0 })).act('read');
  assert.equal(model.task(bad).kind, 'initial');
  assert.deepEqual(model.task(bad).extra, {});
  assert.deepEqual(model.metrics(bad).map(i => i.value), [null, null]);
  const zero = completed(() => ({ hits: 0 })).act('read');
  assert.deepEqual(model.metrics(zero).map(i => i.value), [0, 0]);
  const partial = completed(i => i === 1 ? { hits: null } : { hits: 8 }).act('read');
  const m = model.metrics(partial);
  assert.equal(m[0].value, 80);
  assert.equal(m[0].provisional, true);
  const changed = structuredClone(zero);
  changed.items[0].issue = '条件变化';
  changed.items[0].delta = 5;
  assert.equal(model.metrics(changed)[0].value, null);
  assert.equal(model.metrics(changed)[0].delta, null);
});

test('an active plan retains its identity and separates skipped rounds from completed work', () => {
  const p = completed();
  let v = p.act('plan', { budgetMin: 5, tired: false });
  const id = v.plan.id;
  assert.equal(v.plan.rounds, 3);
  assert.deepEqual(model.planRows(v.plan).map(r => r.status), ['current', 'pending', 'pending']);
  v = p.act('skip', { planId: id, index: 0 });
  const t = model.task(v);
  assert.deepEqual(t.extra, { planId: id, index: 1 });
  assert.equal(t.progress, 1);
  assert.equal(t.completed, 0);
  assert.equal(t.skipped, 1);
  assert.deepEqual(model.planRows(v.plan).map(r => r.status), ['skipped', 'current', 'pending']);
  const reopened = player(JSON.stringify(p.saved())).act('read');
  assert.deepEqual(model.task(reopened).extra, { planId: id, index: 1 });
});

test('a blocked plan keeps its practice map and offers management without a launch', () => {
  const p = completed();
  p.act('plan', { budgetMin: 5, tired: false });
  const v = p.act('read', {}, { ...set, available: () => false });
  assert.equal(v.lobby.step, 'blocked');
  assert.equal(v.recommendation.scene, undefined);
  assert.equal(model.task(v).action, 'details');
  assert.equal(model.task(v).map, 'bonsai');
});

test('an invalid completed practice round is shown as unscored', () => {
  const rows = model.planRows({ rounds: 4, index: 3, closed: false,
    runs: [{ slot: 1, value: 45, issue: null }, { slot: 3, value: null, issue: '未开枪' }] });
  assert.deepEqual(rows.map(r => r.status), ['done', 'skipped', 'invalid', 'current']);
  assert.equal(rows[3].rest, 0);
  assert.equal(rows[0].rest, 30);
});

test('plan estimates match the established coach transition for all supported budgets', () => {
  for (const budgetMin of [1, 2, 3, 5, 10, 15, 1440]) for (const tired of [false, true]) {
    const p = completed(), v = p.act('read');
    const estimate = model.planEstimate(v, budgetMin, tired);
    const actual = p.act('plan', { budgetMin, tired }).plan;
    assert.deepEqual(estimate, { rounds: actual.rounds, seconds: actual.plannedSec });
  }
  for (const n of [0, -1, 1.5, NaN, Infinity, 1441, 'wrong']) assert.equal(model.planEstimate({}, n, false), null);
});

test('fatigue and previous skipped rounds retain the established plan limit', () => {
  const p = completed();
  let v = p.act('plan', { budgetMin: 5, tired: false });
  v = p.act('rest', { planId: v.plan.id, index: 0 });
  assert.equal(model.planEstimate(v, 15, false).rounds, 2);
  assert.equal(model.planEstimate(v, 15, false).rounds, v.cycle.adjustment.cap);
});

test('week activity starts on Monday and excludes future, negative, and nonnumeric values', () => {
  const now = new Date(2026, 11, 22, 20, 0);
  const v = model.weekActivity({ days: { '2026-12-20': 99, '2026-12-21': 120, '2026-12-22': 61.5,
    '2026-12-23': 150, '2026-12-24': -5, '2026-12-25': '60', '2026-12-26': Infinity } }, now);
  assert.deepEqual(v.days.map(d => d.key),
    ['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27']);
  assert.equal(v.activeDays, 2);
  assert.equal(v.seconds, 181.5);
  assert.deepEqual(v.days.map(d => d.today), [false, true, false, false, false, false, false]);
  assert.equal(v.days[2].future, true);
});

test('week boundaries and year changes use local calendar dates', () => {
  const sunday = model.weekActivity(null, new Date(2027, 0, 3, 23, 59));
  assert.equal(sunday.days[0].key, '2026-12-28');
  assert.equal(sunday.days[6].key, '2027-01-03');
  assert.equal(sunday.days[6].today, true);
  assert.equal(sunday.activeDays, 0);
  const monday = model.weekActivity(undefined, new Date(2027, 0, 4, 0, 1));
  assert.equal(monday.days[0].key, '2027-01-04');
  assert.equal(monday.seconds, 0);
});

const source = fs.readFileSync(path.join(__dirname, '../app/personal-coach.js'), 'utf8');
function renderer(initial = null) {
  const storage = new Map(initial === null ? [] : [['personal-coach-v1', initial]]);
  const calls = [], started = [], events = [];
  const send = createSession();
  const document = {
    createElement(tag) {
      return { tagName: tag.toUpperCase(), open: false, children: [], classList: { add() {} },
        addEventListener() {}, setAttribute() {}, scrollIntoView() {},
        append(...v) { this.children.push(...v); }, close() { this.open = false; } };
    },
  };
  const localStorage = { getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const window = {
    dispatchEvent: e => events.push(e.detail.type), __aimLobby: { ready: () => true, start: code => { started.push(code); return true; } },
    __aimDesktop: { coachAssessment: async (raw, action) => { calls.push(action); return send(set, raw, action); } },
  };
  vm.runInNewContext(source, { window, document, localStorage, structuredClone,
    CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts.detail; } },
    setInterval() { return 1; }, clearInterval() {}, setTimeout, performance: { now: () => 0 } });
  return { api: window.__aimCoach, window, calls, events, started, storage };
}

test('the dashboard read is read-only and returns independent snapshots', async () => {
  const raw = JSON.stringify(completed().saved()), r = renderer(raw);
  const view = await r.api.read();
  assert.equal(view.state, 'completed');
  assert.equal(r.storage.get('personal-coach-v1'), raw);
  view.items[0].median = 1234;
  assert.notEqual(r.api.snapshot().items[0].median, 1234);
  assert.deepEqual(r.events, ['read']);
});

test('the renderer continues through the original coach session and launch token', async () => {
  const r = renderer();
  await r.api.read();
  await r.api.action('start');
  assert.equal(JSON.parse(r.storage.get('personal-coach-v1')).assessments.length, 1);
  await r.api.action('launch');
  assert.deepEqual(r.started, ['6973bd707a594514']);
  assert.equal(typeof r.window.__aimCoachRun.bindScene, 'function');
  assert.equal(r.window.__aimCoachRun.nativeToken, undefined);
});

test('a dashboard action cannot delete, restore or skip local records', async () => {
  const r = renderer();
  for (const type of ['clear', 'restore', 'skip', 'finish']) await assert.rejects(r.api.action(type), /教练详情/);
  assert.equal(r.storage.size, 0);
  assert.equal(r.calls.length, 0);
});

test('simultaneous actions return an explicit busy error and never claim a second success', async () => {
  const r = renderer();
  let release;
  r.window.__aimDesktop.coachAssessment = () => new Promise(resolve => { release = resolve; });
  const pending = r.api.read();
  await assert.rejects(r.api.action('start'), /上一项操作/);
  release({ view: { state: 'idle' } });
  await pending;
  assert.equal(r.storage.size, 0);
});

test('a concurrent storage change preserves the new record and rejects a stale write', async () => {
  const r = renderer();
  let release;
  r.window.__aimDesktop.coachAssessment = () => new Promise(resolve => { release = resolve; });
  const pending = r.api.action('start');
  r.storage.set('personal-coach-v1', '{"changed":true}');
  release({ raw: '{"overwrite":true}', view: { state: 'active' } });
  await assert.rejects(pending, /本地记录已变化/);
  assert.equal(r.storage.get('personal-coach-v1'), '{"changed":true}');
});

test('an active playlist cannot create or launch a conflicting coach session', async () => {
  const r = renderer();
  r.window.__aimPlaylist = { live: { id: 'running' } };
  for (const type of ['start', 'resume', 'plan', 'launch']) await assert.rejects(r.api.action(type), /先结束训练清单/);
  assert.equal(r.storage.size, 0);
  assert.equal(r.started.length, 0);
  assert.equal(r.calls.length, 0);
});

test('dashboard actions keep their own session identity and engine selection', async () => {
  const r = renderer();
  await r.api.read();
  await r.api.action('start', { type: 'clear', engine: 'native', id: 'wrong' });
  const start = r.calls.at(-1);
  assert.equal(start.type, 'start');
  assert.equal(start.engine, 'web');
  assert.notEqual(start.id, 'wrong');
});

test('all added modules and the hero art are included by the existing package rules', () => {
  const pkg = require('../app/package.json');
  assert.ok(pkg.build.files.includes('*.js'));
  assert.ok(pkg.build.files.includes('*.css'));
  assert.ok(pkg.build.extraResources.some(x => x.from === 'site'));
  for (const file of ['coach-home.js','coach-home-model.js','coach-home.css','site/local/coach/jett.webp']) {
    assert.equal(fs.existsSync(path.join(__dirname, '../app', file)), true);
  }
  const main = fs.readFileSync(path.join(__dirname, '../app/main.js'), 'utf8');
  assert.ok(main.indexOf('["COACH HOME MODEL"') < main.indexOf('["COACH HOME",'));
  assert.ok(main.indexOf('["PLAYLIST"') < main.indexOf('["COACH HOME",'));
});
