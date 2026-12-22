const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { set, read, player, evidence } = require('./personal-coach-fixture.cjs');
const { adaptEngine, resultFor } = require('../app/personal-coach-bridge.cjs');
const { inspectBackup } = require('../app/personal-coach-assessment.cjs');

function finish(p, opts = {}) {
  const plan = opts.practice ? p.act('read').plan : null;
  const launch = p.act('launch', plan ? { planId: plan.id, index: plan.index } : {});
  const input = evidence(launch);
  input.hits = 4;
  input.seconds = 45;
  input.settings.sensitivity = opts.sensitivity ?? 0.4;
  input.eligible = opts.eligible ?? true;
  input.evidence.motion = { sampled: 10, still: 5, stillHits: 3, releases: 4, rolling: 3 };
  input.evidence.first = { total: 4, hits: 2, moving: 3, movingHits: 1, ...opts.change };
  input.evidence.rows = [{ target: 99 }];
  return p.act('finish', { token: launch.token, index: launch.index, planId: launch.planId,
    result: resultFor(set, input, '1.6.2') });
}
function complete(change = () => ({})) {
  const p = player();
  p.act('start');
  for (let i = 0; i < 8; i++) finish(p, change(i));
  return p;
}

test('the scorer counts the first shot once, preserves a miss and rejects a broken input sequence', () => {
  const src = adaptEngine(read('app/site/next/js/OkAdunfX.js'));
  const start = src.indexOf('function av(e){');
  const doc = JSON.parse(set.scenes[set.items[0].shareCode].doc);
  const scorer = vm.runInNewContext(src.slice(start, src.indexOf('const Ha=180/Math.PI', start)) + ';av(doc)', {
    doc, mo: () => ({}), __aimTrackBlipReset() {}, ve: 1 / 128,
    yi: () => ({ shots: 0, hits: 0, path: 0, jerk: 0, killLog: [] }),
  });
  const step = (tick, strafe, x, hit) => scorer.observe({
    tick, player: { velocity: { x, y: 0 }, weapon: 'vandal' },
    actors: [{ id: 1, alive: true, templateId: doc.actors[0].id }],
  }, hit == null ? [] : [{ kind: 'shot', tick, hitActorId: hit ? 1 : null }],
  { strafe, forward: 0, mouseDx: 0, mouseDy: 0 });
  step(1, 1, 5);
  step(2, 0, 3, false);
  step(3, 0, 2, true);
  step(4, 1, 5);
  step(5, 0, 0, true);
  assert.deepEqual({ ...scorer.coach().first }, { total: 2, moving: 1, hits: 1, movingHits: 0 });
  step(7, 0, 0, true);
  assert.equal(scorer.coach().first, null);
  scorer.reset();
  assert.equal(scorer.coach().first, null);
});

test('review points back to matched scored rounds, survives backup and never stores raw shots', () => {
  const p = complete();
  const data = p.saved();
  assert.equal(data.rounds.filter(r => r.first).length, 6);
  assert.equal(data.rounds[0].first, undefined);
  const raw = JSON.stringify(data);
  assert.doesNotMatch(raw, /"rows"|"target"|tickSeconds|stillHits/);
  const v = inspectBackup(set, raw).view;
  const placement = v.items.find(x => x.ability === 'placement');
  assert.deepEqual(placement.firstReview.roundIds, data.rounds.slice(1, 4).map(r => r.id));
  assert.match(placement.firstReview.suggestion, /固定点/);
  assert.match(v.items.find(x => x.ability === 'duel').firstReview.suggestion, /守住/);
  for (const r of data.rounds) delete r.first;
  const old = inspectBackup(set, JSON.stringify(data)).view;
  assert.equal(old.items[0].firstReview, null);
  assert.deepEqual(old.recommendation.record, v.recommendation.record);
  assert.deepEqual(old.cycle.points, v.cycle.points);
});

test('insufficient, inconsistent, changed and invalid samples never prompt correction', () => {
  for (const opts of [{ change: { total: 2 } }, { change: { movingHits: 3 } }, { sensitivity: 0.7 }, { eligible: false }]) {
    const p = complete(i => i === 2 ? opts : {});
    assert.equal(p.act('read').items[0].firstReview?.suggestion, undefined);
  }
  const p = complete();
  const data = p.saved();
  for (const r of data.rounds.slice(1, 3)) r.first = { version: 1, total: 4, moving: 2, movingHits: 1, hits: 2 };
  assert.equal(inspectBackup(set, JSON.stringify(data)).view.items[0].firstReview.suggestion, undefined);
});

test('backup refuses impossible counters, wrong versions, warmups and extra fields', () => {
  const data = complete().saved();
  for (const patch of [{ version: 2 }, { movingHits: 4 }, { total: 12 }, { hits: -1 }, { rows: [] }]) {
    const d = structuredClone(data);
    Object.assign(d.rounds[1].first, patch);
    assert.throws(() => inspectBackup(set, JSON.stringify(d)));
  }
  data.rounds[0].first = data.rounds[1].first;
  assert.throws(() => inspectBackup(set, JSON.stringify(data)));
});

test('practice uses its own reviewed scene and pace, never counts skipped slots as evidence', () => {
  const p = complete();
  const { plan } = p.act('plan', { budgetMin: 6, tired: false });
  assert.equal(plan.rounds, 4);
  const act = type => p.act(type, { planId: plan.id, index: p.act('read').plan.index });
  finish(p, { practice: true });
  act('skip');
  const v = finish(p, { practice: true });
  assert.match(v.plan.firstReview.message, /1、3/);
  assert.equal(v.plan.firstReview.roundIds.length, 2);
  act('pace');
  const closed = finish(p, { practice: true });
  assert.equal(closed.plan.closed, true);
  assert.equal(closed.plan.firstReview.suggestion, undefined);
  assert.match(closed.plan.firstReview.message, /节奏/);
});
