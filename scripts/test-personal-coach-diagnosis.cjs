const { test } = require('node:test');
const assert = require('node:assert/strict');
const { player } = require('./personal-coach-fixture.cjs');
const { diagnose, rules } = require('../app/personal-coach-diagnosis.cjs');
const { catalog } = require('../app/personal-coach-scenes.cjs');
const model = require('../app/personal-coach-model.cjs');

function assess(p, rounds, retest = false) {
  p.act('start', { retest });
  return p.complete(i => i === 0 || i === 4 ? { hits: 0 } : rounds[i - 1] ?? {}).items[0].diagnosis;
}
const hits = (...counts) => counts.map(n => ({ hits: n }));

test('two of three rounds trigger a low-confidence finding with traceable, persisted evidence', () => {
  const p = player();
  const d = assess(p, hits(4, 5, 0));
  assert.equal(d.record.confidence, 'low');
  assert.match(d.record.ruleVersion, /miss-majority:v1/);
  assert.deepEqual(d.rows.map(r => r.flagged), [true, false, true]);
  for (const field of [d.record.observation, d.record.explanation, d.record.verify, d.basis, d.scope, d.alternative, d.threshold]) assert.ok(field);
  const saved = p.saved();
  assert.deepEqual(saved.diagnoses, [d.record]);
  assert.deepEqual(d.record.roundIds, saved.rounds.slice(1, 4).map(r => r.id));
  const restored = player(model.exportData(saved));
  assert.deepEqual(restored.act('read').items[0].diagnosis, d);
  assert.equal(restored.saved().diagnoses.length, 1);
  assert.ok(restored.act('read').items.filter(x => !x.reviewed).every(x => x.diagnosis === null));
});

test('equal hits and misses, single outliers, and warmups cannot trigger a habit', () => {
  const p = player();
  assert.match(assess(p, hits(5, 5, 5)).message, /没有触发/);
  assert.match(assess(p, hits(4, 5, 8)).message, /未在至少/);
  assert.deepEqual(p.saved().diagnoses, []);
});

test('no findings on incomplete, paused, aborted, invalid or sparse evidence', () => {
  const p = player(); p.act('start');
  for (let i = 0; i < 4; i++) p.round({ hits: 1 });
  assert.equal(p.act('pause').items[0].diagnosis, null);
  assert.equal(p.act('abort').items[0].diagnosis, null);
  for (const patch of [{ shots: 9, hits: 1 }, { shots: 0, hits: 0 }, { hits: null }, { eligible: false }, { snapshot: null }]) {
    const finding = assess(p, [patch, ...hits(0, 1)]);
    assert.ok(finding.message); assert.equal(finding.record, undefined);
  }
  assert.equal(p.saved().diagnoses.length, 0);
});

test('all three repeats stay at medium confidence and configurable gates only tighten evidence', () => {
  const p = player();
  assert.equal(assess(p, hits(2, 3, 4)).record.confidence, 'medium');
  assess(p, hits(3, 8, 4));
  const data = p.saved();
  const apply = overrides => diagnose(data, data.assessments.at(-1), catalog[0], null, { ...rules, ...overrides });
  assert.equal(apply({ minRepeats: 3 }).record, undefined);
  assert.equal(apply({ minShots: 11 }).record, undefined);
  assert.throws(() => apply({ minRepeats: 1 }));
  assert.throws(() => apply({ dropPoints: 0 }));
});

test('retest includes all six rounds, uses the original median, and compares unrounded percentage points', () => {
  const p = player(); assess(p, hits(9, 7, 6));
  const exact = assess(p, hits(6, 6, 9), true);
  assert.match(exact.record.ruleVersion, /baseline-drop/);
  assert.deepEqual(exact.rows.map(r => r.flagged), [false, false, false, true, true, false]);
  assert.equal(exact.record.roundIds.length, 6);
  const near = assess(p, [{ hits: 6001, shots: 10000 }, ...hits(6, 7)], true);
  assert.equal(near.record, undefined);
  const repeated = assess(p, hits(3, 4, 2), true);
  assert.match(repeated.record.observation, /70.0%/);
  assert.equal(repeated.record.confidence, 'medium');
  assert.equal(p.saved().diagnoses.length, 2);
});

test('baseline sample size, scene review and identical conditions are required across assessments', () => {
  const p = player(); assess(p, hits(8, 8, 8));
  const snapshot = { ...p.saved().rounds[1].snapshot, sensitivity: 0.75 };
  assert.match(assess(p, hits(2, 3, 4).map(r => ({ ...r, snapshot })), true).message, /条件不同/);
  assert.match(assess(p, [{ hits: 2, snapshot }, ...hits(2, 3)], true).message, /条件变化/);
  const q = player(); assess(q, [{ hits: 8, shots: 9 }, ...hits(8, 8)]);
  assert.match(assess(q, hits(2, 3, 4), true).message, /样本不足/);
  const saved = q.saved(); saved.scenes[0].version++;
  assert.match(player(JSON.stringify(saved)).act('read').items[0].diagnosis.message, /场景/);
  assert.equal(q.saved().diagnoses.length, 0);
});

test('a duel finding only cites duel rounds and cannot claim unobserved movement or reaction metrics', () => {
  const p = player(); p.act('start');
  const v = p.complete(i => i > 4 ? { hits: 1 } : { hits: 7 });
  const d = v.items.find(x => x.ability === 'duel').diagnosis;
  assert.deepEqual(d.record.roundIds, p.saved().rounds.slice(5).map(r => r.id));
  assert.match(d.record.verify, /守住/);
  assert.doesNotMatch(JSON.stringify(d), /急停|反应时|首发|移动开火/);
});
