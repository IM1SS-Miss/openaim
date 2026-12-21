const { test } = require('node:test');
const assert = require('node:assert/strict');
const { player, evidence, set } = require('./personal-coach-fixture.cjs');
const { createSession } = require('../app/personal-coach-assessment.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const model = require('../app/personal-coach-model.cjs');

function ready() {
  const p = player(); p.act('start'); p.complete(i => ({ hits: i < 4 ? 3 : 8 })); return p;
}
function runPlan(p, results, feedback, tired = false) {
  let view = p.act('plan', { budgetMin: [0,1,3,4,6][results.length], tired });
  const act = (type, extra = {}) => p.act(type, { planId: view.plan.id, index: view.plan.index, ...extra });
  for (const patch of results) {
    if (patch === 'skip') { view = act('skip'); continue; }
    const launch = act('launch');
    const result = resultFor(set, { ...evidence(launch), seconds: 35 }, '1.6.2');
    view = act('finish', { token: launch.token, result: { ...result, ...patch } });
  }
  if (feedback) view = act('feedback', { feedback });
  return view.cycle;
}
const next = p => p.act('plan', { budgetMin: 10, tired: false }).plan;

test('compare multiple retests only to their original baseline; changed conditions and partial data break the trend', () => {
  const p = ready();
  const retest = fn => { p.act('start', { retest: true }); return p.complete(fn).cycle; };
  const snap = p.saved().rounds[1].snapshot;
  retest(i => i < 4 ? { snapshot: { ...snap, build: 'changed' } } : {});
  retest(i => i === 1 ? { shots: null } : {});
  const c = retest(i => ({ hits: [5,4,5,6][i % 4] }));
  const rows = c.points.map(x => x.items[0]);
  assert.deepEqual(rows.map(r => r.delta), [null,null,null,20]);
  assert.equal(rows[3].spread, 20); assert.match(rows[1].issue, /条件/); assert.match(rows[2].issue, /不足/);
  p.act('start'); assert.equal(p.complete().cycle.points.length, 1);
});

test('a week or three played sessions trigger review; skipped plans count only against completion', () => {
  const p = ready(); const raw = model.exportData(p.saved()); const start = p.saved().assessments[0].startedAt;
  const at = ms => createSession()(set, raw, { type: 'read' }, start + ms).view.cycle.due;
  assert.equal(at(604799999), false); assert.equal(at(604800000), true);
  runPlan(p, ['skip']); runPlan(p, [{}]); assert.equal(runPlan(p, [{}]).due, false);
  const c = runPlan(p, [{}]); assert.equal(c.due, true); assert.equal(c.adjustment.kind, '复测');
  assert.deepEqual([c.completed, c.planned, c.seconds], [3,4,105]);
  p.act('start', { retest: true }); const after = p.complete(i => ({ hits: i < 4 ? 3 : 8 })).cycle;
  assert.ok(after.previous && !after.due); assert.equal(after.completed, 3);
  assert.equal(runPlan(p, [{ seconds: null }]).seconds, null);
  assert.equal(p.act('read').cycle.planned, 1);
});

test('progression needs two valid stable rounds and positive feedback; never use a single high score', () => {
  for (const [runs, feedback, expected] of [
    [[{ hits: 10 }], 'steady', '保持'], [[{},{}], null, '保持'], [[{},{}], 'steady', '进阶'],
    [[{ shots: 8 },{}], 'steady', '保持'], [[{}, { eligible:false }], 'steady', '保持'],
    [[{hits:4},{hits:6}], 'steady', '巩固'], [[{hits:2},{hits:3}], 'steady', '减压']]) {
    const p = ready(); const c = runPlan(p, runs, feedback, true);
    assert.equal(c.adjustment.kind, expected); assert.ok(c.adjustment.reason);
    assert.equal(next(p).pace, expected === '进阶' ? 'normal' : 'slow');
  }
});

test('feedback and skipped sessions change the next plan without overriding the time budget', () => {
  for (const feedback of ['bored','difficult','rushed','fatigued',null]) {
    const p = ready(); const c = runPlan(p, feedback ? [{},{}] : [{},'skip'], feedback);
    assert.ok(c.adjustment.reason); assert.equal(next(p).rounds, 2);
  }
  const p = ready(); runPlan(p, [{}], 'fatigued');
  assert.equal(p.act('plan', { budgetMin: 1, tired: false }).plan.rounds, 1);
});

test('retest decline changes actual plan pace, and settings differences prevent progression', () => {
  const p = ready(); p.act('start', { retest: true });
  const v = p.complete(i => ({ hits: i < 4 ? 2 : 8 }));
  assert.match(v.cycle.adjustment.reason, /初测低/); assert.equal(next(p).pace, 'slow');
  const q = ready(); runPlan(q,[{},{}],'steady',true);
  const saved = q.saved(); saved.rounds.at(-1).snapshot.sensitivity = 0.6;
  const restored = player(model.exportData(saved));
  assert.match(restored.act('read').cycle.adjustment.reason, /设置/); assert.equal(next(restored).pace, 'slow');
});

const match = { previous: null, goal: 'stop', difficulty: 'hard', opportunities: 4, successes: 1 };
test('self-reports are local, survive reload, and change only transfer advice', () => {
  const p = ready(); const before = p.saved(), view = p.act('read');
  assert.equal(before.matchReports, undefined);
  const c = p.act('match', match).cycle;
  assert.match(c.transfer, /情境/); assert.deepEqual(c.points, view.cycle.points);
  assert.deepEqual(c.adjustment, view.cycle.adjustment); assert.throws(() => p.act('match', match));
  const q = player(model.exportData(p.saved()));
  const again = q.act('match', { ...match, previous: c.previousMatch, opportunities: 0, successes: 0 }).cycle;
  assert.match(again.transfer, /没有观察机会/); assert.notEqual(again.previousMatch, c.previousMatch);
  const { matchReports, ...rest } = q.saved(); assert.equal(matchReports.length, 2); assert.deepEqual(rest, before);
  q.act('start'); assert.equal(q.complete().cycle.matches.length, 0);
});

test('invalid self-reports fail on entry and restore, without overwriting valid history', () => {
  const p = ready();
  for (const patch of [{goal:'other'}, {difficulty:'other'}, {opportunities: -1}, {successes: NaN}, {successes: 5}, {successes:1.5}])
    assert.throws(() => p.act('match', { ...match, ...patch }));
  p.act('match', match);
  const saved = p.saved(); saved.matchReports[0].successes = 5;
  assert.throws(() => model.validate(saved), /match report/);
  next(p); assert.throws(() => p.act('match', { ...match, previous: p.saved().matchReports[0].id }), /训练结束/);
});
