const { test } = require('node:test');
const assert = require('node:assert/strict');
const { player, set } = require('./personal-coach-fixture.cjs');
const { createSession } = require('../app/personal-coach-assessment.cjs');
const { practice } = require('../app/personal-coach-scenes.cjs');

function assessed(fn) {
  const p = player();
  p.act('start');
  p.complete(fn);
  return p;
}
const reopen = p => player(JSON.stringify(p.saved()));
const options = { budgetMin: 5, tired: false };
const week = 7 * 86400000;

test('idle, paused and resumed assessments keep their own next round', () => {
  const p = player();
  assert.equal(p.act('read').lobby.step, 'initial');
  p.act('start'); p.round(); p.act('pause');
  const q = reopen(p);
  assert.equal(q.act('read').lobby.step, 'paused');
  const v = q.act('resume');
  assert.equal(v.lobby.step, 'active'); assert.equal(v.next.phase, 'scored');
  assert.equal(q.act('abort').lobby.step, 'initial');
});

test('no valid scored rounds cannot seed a retest, even with two valid warmups or after reload', () => {
  for (const patch of [{ hits: 0, shots: 0 }, { hits: null }, { eligible: false }]) {
    const p = assessed(i => i % 4 ? patch : {});
    const old = createSession()(set, JSON.stringify(p.saved()), { type: 'read' }, week + 2000).view;
    assert.equal(old.cycle.due, false);
    for (const q of [p, reopen(p)]) {
      const v = q.act('read');
      assert.deepEqual(v.lobby, { step: 'initial', canRetest: false });
      assert.equal(v.recommendation.scene, undefined);
      assert.throws(() => q.act('start', { retest: true }), /没有有效计分轮/);
      assert.equal(q.act('start').baselineId, null);
      assert.equal(q.saved().assessments[0].state, 'completed');
    }
  }
});

test('no diagnosis is different from no baseline; a failed retest keeps its valid original baseline', () => {
  const p = assessed();
  const first = p.act('read');
  assert.equal(first.recommendation.scene, undefined);
  assert.equal(first.lobby.canRetest, true);
  p.act('start', { retest: true });
  const v = p.complete(() => ({ hits: 0, shots: 0 }));
  assert.equal(v.lobby.step, 'retest');
  assert.equal(reopen(p).act('start', { retest: true }).baselineId, first.id);
  const short = assessed(() => ({ hits: 0, shots: 9 })).act('read');
  assert.equal(short.recommendation.scene, undefined);
});

test('real zero hits support a reviewed local recommendation with traceable evidence for either ability', () => {
  for (const entry of practice) {
    const p = assessed(i => ({ hits: (i < 4 ? 'placement' : 'duel') === entry.ability ? 0 : 7 }));
    const { lobby, recommendation: rec } = reopen(p).act('read');
    assert.equal(lobby.step, 'plan'); assert.equal(rec.scene.shareCode, entry.shareCode);
    assert.ok(rec.goal); assert.match(rec.record.observation, /3 轮/);
    assert.deepEqual(rec.record.roundIds, p.saved().rounds.filter(r => r.phase === 'scored' &&
      p.saved().scenes.find(s => s.id === r.sceneId).ability === entry.ability).map(r => r.id));
    const data = JSON.stringify(p.saved());
    const due = createSession()(set, data, { type: 'read' }, week + 2000).view;
    assert.equal(due.lobby.step, 'retest'); assert.ok(due.cycle.dueReason);
  }
});

test('active plan takes precedence over due date; local conflicts block launch but keep exit and recovery', () => {
  const p = assessed(i => ({ hits: i < 4 ? 1 : 9 }));
  const { plan } = p.act('plan', options);
  const progress = { planId: plan.id, index: 0 };
  p.act('skip', progress);
  const q = reopen(p);
  const v = createSession()(set, JSON.stringify(p.saved()), { type: 'read' }, week + 2000).view;
  assert.equal(v.cycle.due, true); assert.equal(v.lobby.step, 'practice');
  assert.equal(v.plan.index, 1); assert.equal(v.lobby.canRetest, false);
  const conflict = { ...set, available: code => code !== v.recommendation.scene.shareCode };
  const blocked = q.act('read', {}, conflict);
  assert.equal(blocked.lobby.step, 'blocked'); assert.equal(blocked.recommendation.scene, undefined);
  assert.throws(() => q.act('launch', { planId: plan.id, index: 1 }, conflict), /不可用/);
  assert.equal(q.act('read').lobby.step, 'practice');
  assert.equal(q.act('rest', { planId: plan.id, index: 1 }, conflict).lobby.canRetest, true);
});

test('same-code public metadata cannot replace local files or silently swap the displayed plan', () => {
  const p = assessed(() => ({ hits: 1 }));
  const original = p.act('read').recommendation.scene;
  const other = structuredClone(set);
  delete other.scenes[original.shareCode];
  other.catalog = [{ ...original, reviewed: true }];
  assert.notEqual(p.act('read', {}, other).recommendation.scene.id, original.id);
  assert.throws(() => p.act('plan', { ...options, sceneId: original.id }, other), /场景已变化/);
  const none = { ...other, available: () => false };
  assert.equal(p.act('read', {}, none).recommendation.scene, undefined);
  assert.throws(() => p.act('plan', options, none));
  assert.equal(p.saved().plans.length, 0);
});
