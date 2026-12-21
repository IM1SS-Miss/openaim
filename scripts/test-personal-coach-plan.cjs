const { test } = require('node:test');
const assert = require('node:assert/strict');
const { player, evidence, set } = require('./personal-coach-fixture.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const { practice, selectPractice, selectBaseline, matchesReview } = require('../app/personal-coach-scenes.cjs');
const model = require('../app/personal-coach-model.cjs');

function ready(ability = 'placement') {
  const p = player(); p.act('start');
  p.complete(i => ({ hits: (i < 4 ? 'placement' : 'duel') === ability ? 3 : 7 }));
  return p;
}
const create = (p, budgetMin = 5, tired = false) => p.act('plan', { budgetMin, tired }).plan;
function act(p, type, extra = {}, source = set) {
  const plan = p.act('read').plan;
  return p.act(type, { planId: plan.id, index: plan.index, ...extra }, source);
}
function finish(p, launch, patch = {}) {
  const result = resultFor(set, { ...evidence(launch), seconds: 34.5 }, '1.6.2');
  return act(p, 'finish', { token: launch.token, result: { ...result, ...patch } });
}

test('budget includes rests, caps volume and reduces it on tired days', () => {
  for (const [mins, expected] of [[1, 1], [2, 1], [3, 2], [4, 3], [5, 3], [6, 4], [30, 4]]) {
    const plan = create(ready(), mins);
    assert.equal(plan.rounds, expected); assert.ok(plan.plannedSec <= mins * 60);
  }
  const tired = create(ready(), 15, true);
  assert.equal(tired.pace, 'slow'); assert.equal(tired.rounds, 2);
  for (const invalid of [0, -1, 1.5, NaN, Infinity, 1441]) assert.throws(() => create(ready(), invalid));
});

test('reviewed independent drills match diagnoses; missing evidence and changed sources cannot launch', () => {
  for (const e of practice) {
    const p = ready(e.ability);
    const doc = JSON.parse(set.scenes[e.shareCode].doc);
    assert.equal(doc.rules.duration, 60); assert.equal(doc.rules.weapon, 'vandal');
    assert.equal(doc.rules.scoring, 'clicking');
    if (e.ability === 'placement') assert.ok(doc.spawners.length === 15 && doc.spawners.every(s => s.kind === 'fixed'));
    else assert.ok(doc.actors.every(a => a.behaviors.some(b => b.kind === 'shooter')));
    const changed = structuredClone(set); changed.scenes[e.shareCode].doc += ' ';
    assert.match(p.act('read', {}, changed).recommendation.message, /审核/);
    assert.throws(() => p.act('plan', { budgetMin: 4, tired: false }, changed));
    const plan = create(p); assert.equal(plan.ability, e.ability);
    assert.notEqual(plan.sceneId, selectBaseline(set, e.ability, 'initial').scene.id);
    assert.throws(() => act(p, 'launch', {}, changed));
    assert.equal(act(p, 'launch').scene.shareCode, e.shareCode);
  }
  assert.equal(selectPractice(set, 'movement').scene, undefined);
  const p = ready('none'); assert.match(p.act('read').recommendation.message, /证据/); assert.throws(() => create(p));
});

test('one consistent finding wins over a weaker finding; old assessments acquire their evidence at planning', () => {
  const p = player(); p.act('start'); p.complete(i => ({ hits: i === 3 ? 7 : 2 }));
  const old = p.saved(); old.diagnoses = [];
  const q = player(JSON.stringify(old));
  assert.equal(create(q).ability, 'duel'); assert.equal(q.saved().diagnoses.length, 1);
  assert.throws(() => create(q)); assert.throws(() => q.act('start', { retest: true }));
});

test('reload and duplicate results never complete attempts; practice remains outside trends', () => {
  const p = ready(); create(p, 1); const first = act(p, 'launch');
  const q = player(JSON.stringify(p.saved()));
  assert.throws(() => finish(q, first));
  assert.equal(q.act('read').plan.interrupted, 1);
  const second = act(q, 'launch'); assert.throws(() => finish(q, first));
  for (const patch of [{ watched: true }, { source: 'pw' }, { end: null }, { sceneHash: 'other' }, { engine: 'native' }]) {
    assert.throws(() => finish(q, second, patch));
  }
  const view = finish(q, second); assert.equal(view.plan.runs.length, 1);
  assert.equal(view.plan.playedSec, 34.5); assert.equal(view.plan.interrupted, 1);
  assert.equal(view.plan.runs[0].value, 60); assert.equal(view.progress, 8);
  assert.throws(() => finish(q, second));
  const data = q.saved(), r = data.rounds.at(-1);
  assert.equal(r.assessmentId, null); assert.equal(model.trendKey(data, r.id), null);
  assert.equal(matchesReview(data.scenes.at(-1), r.snapshot), false);
  assert.equal(data.diagnoses.length, 1); assert.equal(q.act('start', { retest: true }).progress, 0);
});

test('difficulty changes only future goals; skipped rounds and feedback persist independently', () => {
  const p = ready(); create(p, 4);
  finish(p, act(p, 'launch'), { hits: 4 });
  assert.throws(() => act(p, 'feedback', { feedback: 'steady' }));
  act(p, 'pace'); finish(p, act(p, 'launch'), { hits: 4 });
  const plan = act(p, 'skip').plan;
  assert.deepEqual(plan.runs.map(r => r.met), [false, true]);
  assert.equal(plan.closed, true); assert.equal(plan.skipped, 1); assert.equal(plan.playedSec, 69);
  assert.throws(() => act(p, 'skip'));
  act(p, 'feedback', { feedback: 'rushed' });
  assert.equal(player(model.exportData(p.saved())).act('read').plan.feedback, 'rushed');
  const bad = p.saved(); bad.completions.push({ ...bad.completions.at(-1), id: 'overflow' });
  assert.throws(() => model.validate(bad));
});

test('stale actions, invalid timestamps and changed conditions cannot earn credit', () => {
  const p = ready(); const original = create(p, 3);
  assert.throws(() => act(p, 'skip', { id: 'other' }));
  act(p, 'skip');
  assert.throws(() => act(p, 'skip', { index: original.index }));
  const launch = act(p, 'launch');
  const early = p.saved(); early.completions.at(-1).at = original.createdAt - 1;
  assert.throws(() => model.validate(early), /attempt before plan/);
  assert.throws(() => finish(p, launch, { seconds: -1 }));
  const run = finish(p, launch, { eligible: false }).plan.runs[0];
  assert.equal(run.slot, 2); assert.equal(run.value, null); assert.equal(run.met, false);
  p.act('start', { retest: true }); p.complete();
  assert.throws(() => p.act('feedback', { planId: original.id, index: 2, feedback: 'steady' }));
});

test('fatigue ends remaining rounds without invented measurements or catch-up; zero shots stay missing', () => {
  const p = ready('duel'); create(p, 10);
  finish(p, act(p, 'launch'), { shots: 0, hits: 0, seconds: null });
  const plan = act(p, 'rest').plan;
  assert.equal(plan.runs[0].value, null); assert.equal(plan.playedSec, null);
  assert.equal(plan.skipped, 3); assert.equal(plan.feedback, 'fatigued');
  assert.match(plan.advice, /休息/); assert.equal(create(p, 1).rounds, 1);
});
