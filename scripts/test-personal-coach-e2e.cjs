const { test } = require('node:test');
const assert = require('node:assert/strict');
const { player, set, evidence } = require('./personal-coach-fixture.cjs');
const { createSession, inspectBackup } = require('../app/personal-coach-assessment.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const model = require('../app/personal-coach-model.cjs');

function prepared() {
  const p = player();
  p.act('start');
  p.complete(i => ({ hits: i < 4 ? 3 : 8 }));
  p.act('plan', { budgetMin: 3, tired: true });
  return p;
}
function launch(p) {
  const plan = p.act('read').plan;
  return p.act('launch', { planId: plan.id, index: plan.index });
}
function finish(l) {
  return { type: 'finish', id: l.id, index: l.index, token: l.token, planId: l.planId,
    result: resultFor(set, { ...evidence(l), seconds: 47 }, '1.6.2') };
}

test('offline round trip: diagnose, interrupt, recover, practise, report, retest and restore', () => {
  const p = prepared();
  const lost = launch(p);
  const q = player(model.exportData(p.saved()));
  assert.throws(() => q.act('finish', finish(lost)), /中断/);
  assert.equal(q.act('read').plan.interrupted, 1);
  for (let i = 0; i < 2; i++) q.act('finish', finish(launch(q)));
  const plan = q.act('read').plan;
  assert.equal(plan.runs.length, 2);
  assert.equal(plan.playedSec, 94);
  const feedback = q.act('feedback', { planId: plan.id, index: 2, feedback: 'steady' });
  assert.equal(feedback.cycle.adjustment.kind, '进阶');
  q.act('match', { previous: null, goal: 'angle', opportunities: 4, successes: 2, difficulty: 'hard' });
  q.act('start', { retest: true });
  const view = q.complete(i => ({ hits: i < 4 ? 4 : 8 }));
  assert.equal(view.items[0].delta, 10);
  assert.equal(view.cycle.matches.length, 1);
  assert.equal(view.cycle.completed, 2);
  assert.equal(view.cycle.seconds, 94);
  const backup = model.exportData(q.saved());
  const send = createSession();
  assert.deepEqual(send(set, null, { type: 'preview', backup }).counts,
    { assessments: 2, rounds: 18, plans: 1, reports: 1 });
  const empty = send(set, backup, { type: 'clear' });
  assert.equal(empty.view.state, 'idle');
  const restored = send(set, null, { type: 'restore', backup }, 3000);
  assert.deepEqual(restored.view, view);
  assert.deepEqual(JSON.parse(restored.raw), q.saved());
  assert.equal(player(restored.raw).act('plan', { budgetMin: 5, tired: false }).plan.pace, 'normal');
});

test('preview is read-only; clearing or replacing during an attempt invalidates its token', () => {
  const saved = model.exportData(prepared().saved());
  for (const type of ['preview', 'restore', 'clear']) {
    const send = createSession();
    const { id, plan } = send(set, saved, { type: 'read' }).view;
    const run = send(set, saved, { type: 'launch', id, index: 0, planId: plan.id });
    send(set, run.raw, { type, backup: run.raw });
    const settle = () => send(set, run.raw, finish(run.launch));
    if (type === 'preview') assert.equal(settle().view.plan.runs.length, 1);
    else assert.throws(settle, /中断/);
  }
});

test('older documents work without self-reports; malformed and disconnected backups cannot replace data', () => {
  const old = prepared().saved();
  assert.equal(old.matchReports, undefined);
  const backup = JSON.stringify(old);
  assert.equal(inspectBackup(set, backup).counts.reports, 0);
  const q = player(backup);
  q.act('rest', { planId: old.plans[0].id, index: 0 });
  q.act('start', { retest: true });
  q.complete();
  q.act('start', { retest: true });
  q.complete();
  const bad = q.saved();
  bad.rounds[8].phase = 'practice'; // neither the original nor the most recent assessment
  const orphan = q.saved();
  orphan.plans[0].feedback = null;
  orphan.completions = [];
  const send = createSession();
  for (const input of ['{', 'null', null, JSON.stringify(bad), JSON.stringify(orphan),
    JSON.stringify({ ...old, schemaVersion: 99 }), JSON.stringify({ ...old, rounds: [] })]) {
    for (const type of ['preview', 'restore']) assert.throws(() => send(set, backup, { type, backup: input }), /备份/);
  }
  const result = send(set, '{', { type: 'restore', backup });
  assert.equal(result.raw, backup);
  assert.equal(send(set, '{', { type: 'clear' }).view.state, 'idle');
});

test('paused assessments resume at their saved position, never at the unfinished launch', () => {
  const p = player();
  p.act('start'); p.round(); p.act('launch'); p.act('pause');
  const saved = model.exportData(p.saved());
  const restored = createSession()(set, null, { type: 'restore', backup: saved });
  const q = player(restored.raw);
  assert.equal(q.act('resume').progress, 1);
  assert.equal(q.complete().progress, 8);
  assert.equal(q.saved().rounds.length, 8);
});
