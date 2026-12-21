const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { catalog } = require('../app/personal-coach-scenes.cjs');
const { createSession } = require('../app/personal-coach-assessment.cjs');
const { resultFor, adaptEngine, adaptView } = require('../app/personal-coach-bridge.cjs');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8').replace(/^\uFEFF/, '');
const set = { items: [], scenes: {} };
for (const entry of catalog.filter(x => x.reviewed)) {
  const { item, scene } = JSON.parse(read(`scenarios/${entry.file}`));
  if (typeof scene.doc !== 'string') scene.doc = JSON.stringify(scene.doc);
  set.items.push(item);
  set.scenes[item.shareCode] = scene;
}
function evidence({ scene: { shareCode, sceneHash }, token }) {
  const doc = JSON.parse(set.scenes[shareCode].doc);
  return { shareCode, sceneHash, engine: 'web', source: 'workshop', watched: false,
    id: token, hits: 6, shots: 10, eligible: true, end: 'time',
    evidence: { map: doc.environment.map, scenario: doc.meta.id, scoring: doc.rules.scoring, weapon: 'vandal',
      actors: doc.actors.length, spawners: doc.spawners.length, durationSec: 60 },
    settings: { sensitivity: 0.4, crosshair: 'dot', resolution: '1920x1080', display: '1080p', stable: true } };
}
function player(initial = null) {
  const send = createSession();
  let raw = initial, view, clock = 1000;
  function act(type, props = {}, source = set) {
    const result = send(source, raw, { type, id: view?.id, index: view?.progress, ...props }, ++clock);
    if (!['read', 'launch'].includes(type)) raw = result.raw;
    view = result.view;
    return result.launch || view;
  }
  function round(patch = {}) {
    const launch = act('launch');
    const input = evidence(launch);
    const result = resultFor(set, input, '1.6.2');
    return act('finish', { token: launch.token, result: { ...result, ...patch } });
  }
  function complete(fn = () => ({})) {
    while (view.state === 'active') round(fn(view.progress));
    return view;
  }
  act('read');
  return { act, round, complete, saved: () => JSON.parse(raw) };
}

test('v1 uses reviewed scenes, excludes warmups and records three scored samples per ability', () => {
  const p = player();
  assert.equal(p.act('start').total, 8);
  const v = p.complete(i => ({ hits: [10, 3, 8, 6][i % 4] }));
  assert.equal(v.state, 'completed');
  assert.equal(v.items.length, 5);
  assert.deepEqual(v.items.filter(x => !x.reviewed).map(x => x.ability), ['tracking', 'preaim', 'movement']);
  for (const item of v.items) {
    assert.equal(item.median, item.reviewed ? 60 : null);
    assert.equal(item.valid, item.reviewed ? 3 : 0);
    assert.deepEqual(item.range, item.reviewed ? [30, 80] : null);
    assert.equal(item.delta, null);
  }
  assert.equal(new Set(p.saved().rounds.map(r => r.id)).size, 8);
  assert.deepEqual(player(JSON.stringify(p.saved())).act('read'), v);
});

test('interruption, pause, relaunch, duplicates and aborted rounds cannot credit a stale result', () => {
  const p = player(); p.act('start'); p.round();
  const a = p.act('launch');
  const late = { token: a.token, result: resultFor(set, evidence(a), '1.6.2') };
  assert.throws(() => player(JSON.stringify(p.saved())).act('finish', late));
  assert.equal(p.act('pause').progress, 1);
  assert.throws(() => p.act('launch'));
  assert.equal(p.act('resume').next.phase, 'scored');
  assert.throws(() => p.act('finish', late));
  const b = p.act('launch');
  assert.throws(() => p.act('finish', late));
  const current = { ...late, token: b.token, result: resultFor(set, evidence(b), '1.6.2') };
  assert.equal(p.act('finish', current).progress, 2);
  assert.throws(() => p.act('finish', current));
  assert.throws(() => p.round({ id: b.token }));
  p.act('abort'); assert.throws(() => p.act('resume'));
  assert.equal(p.saved().rounds.length, 2);
  assert.equal(p.act('start').progress, 0);
});

test('revalidate actual source and reject foreign, watched, Native and unfinished results', () => {
  const p = player(); p.act('start');
  const changed = structuredClone(set);
  changed.scenes[set.items[0].shareCode].doc += ' ';
  assert.throws(() => p.act('launch', {}, changed), /场景/);
  for (const patch of [{ watched: true }, { engine: 'native' }, { source: 'pw' }, { sceneHash: 'old' },
    { shareCode: 'other' }, { end: null }, { hits: 11 }]) assert.throws(() => p.round(patch));
  assert.equal(p.act('read').progress, 0);
  const input = evidence(p.act('launch'));
  input.evidence.actors++;
  assert.throws(() => resultFor(set, input, '1'), /实际场景/);
});

test('missing counts, zero shots, low samples and real zero percent remain distinct', () => {
  const p = player(); p.act('start');
  const first = p.complete(i => [{}, { shots: 0, hits: 0 }, { hits: null }, { hits: 0 }, {},
    { snapshot: null }, { eligible: false }, { shots: null }][i]);
  const [placement, , duel] = first.items;
  assert.equal(placement.valid, 1); assert.equal(placement.median, 0);
  assert.deepEqual(placement.runs.map(x => x.issue), ['未开枪', '缺少命中或枪数', null]);
  assert.equal(duel.valid, 0); assert.equal(duel.median, null);
  assert.match(duel.runs[0].issue, /条件缺失/);
  p.act('start', { retest: true });
  const next = p.complete().items[0];
  assert.equal(next.delta, null); assert.match(next.issue, /初测样本不足/);
});

test('compare medians against the original baseline only for complete, stable like-for-like retests', () => {
  const p = player(); p.act('start'); p.complete();
  p.act('start', { retest: true });
  assert.equal(p.complete(() => ({ hits: 8 })).items[0].delta, 20);
  const snapshot = p.saved().rounds[1].snapshot;
  for (const patch of [{ sensitivity: 0.35 }, { crosshair: 'plus' }, { resolution: '1280x720' }, { build: '2' }]) {
    p.act('start', { retest: true });
    const item = p.complete(() => ({ snapshot: { ...snapshot, ...patch } })).items[0];
    assert.equal(item.delta, null); assert.match(item.issue, /条件不同/);
  }
  p.act('start', { retest: true });
  const mixed = p.complete(i => i === 1 ? { snapshot: { ...snapshot, sensitivity: 1 } } : {}).items[0];
  assert.equal(mixed.median, null); assert.equal(mixed.delta, null); assert.match(mixed.issue, /分轮/);
});

test('incompatible protocol, scene version and incomplete saved sequences cannot silently compare', () => {
  const p = player(); p.act('start'); p.complete();
  const old = p.saved(); old.assessments[0].protocolVersion = 2;
  const past = player(JSON.stringify(old));
  assert.match(past.act('read').items[0].issue, /协议/);
  assert.throws(() => past.act('start', { retest: true }));
  const changed = p.saved(); changed.scenes[0].version++;
  const upgraded = player(JSON.stringify(changed));
  assert.match(upgraded.act('read').items[0].issue, /场景/);
  upgraded.act('start', { retest: true }); assert.throws(() => upgraded.act('launch'));
  const short = p.saved(); short.rounds.pop();
  assert.throws(() => player(JSON.stringify(short)), /不完整/);
});

test('actual weapon and duration are not filled from requirements; incomplete snapshots stay missing', () => {
  const p = player(); p.act('start'); p.round();
  const input = evidence(p.act('launch'));
  input.evidence.weapon = 'phantom'; input.evidence.durationSec = 30;
  const observed = resultFor(set, input, '1.6.2');
  assert.equal(observed.snapshot.weapon, 'phantom'); assert.equal(observed.snapshot.durationSec, 30);
  const row = p.round(observed).items[0];
  assert.equal(row.median, null); assert.match(row.runs[0].issue, /武器/);
  p.round();
  const partial = p.round().items[0];
  assert.equal(partial.valid, 2); assert.equal(partial.median, 60); assert.equal(partial.delta, null);
  delete input.settings.crosshair;
  assert.equal(resultFor(set, input, '1.6.2').snapshot, null);
});

test('both shipped Web scorers count real shots, detect mixed weapons and reset; hooks fail closed on drift', () => {
  for (const dir of ['app/site/next/js', 'app/site/_assets/r20261021-1/next/js']) {
    const source = read(`${dir}/OkAdunfX.js`);
    const engine = adaptEngine(source);
    assert.equal(engine.split('__aimCoachRun?.capture').length, 3);
    const broken = source.replace('function av(e){', 'function other(e){');
    assert.equal(adaptEngine(broken), broken);
    const scorer = engine.slice(engine.indexOf('function av(e){'), engine.indexOf('const Ha=180/Math.PI', engine.indexOf('function av(e){')));
    const doc = JSON.parse(set.scenes[set.items[0].shareCode].doc);
    const score = vm.runInNewContext(`${scorer};av(doc)`, { doc, mo: () => ({}), __aimTrackBlipReset() {}, ve: 1/128,
      yi: () => ({ shots: 0, hits: 0, path: 0, jerk: 0, killLog: [] }) });
    const fire = weapon => score.observe({ tick: 1, player: { weapon }, actors: [] }, [{ kind: 'shot' }], { mouseDx: 0, mouseDy: 0 });
    fire('vandal'); assert.equal(score.coach().weapon, 'vandal');
    fire('classic'); assert.equal(score.coach().weapon, 'mixed'); assert.equal(score.result().shots, 2);
    score.reset(); assert.equal(score.coach().weapon, null);
    const view = read(`${dir}/Hwnlm6zD.js`);
    assert.notEqual(adaptView(view), view);
  }
});
