const test = require('node:test');
const assert = require('node:assert/strict');
const { history } = require('./benchmark-coach.cjs');
const { set } = require('./personal-coach-fixture.cjs');
const { createSession, inspectBackup } = require('../app/personal-coach-assessment.cjs');

test('large restored series retain every point and compare each retest to the original baseline', () => {
  const data = JSON.parse(history(150));
  // Change a single assessment with no stored diagnosis for this ability.
  for (const row of data.rounds) {
    if (row.assessmentId === 'assessment-23' && row.phase === 'scored' && row.snapshot.targetProfile === data.rounds[6].snapshot.targetProfile) {
      row.hits = 5;
    }
  }
  const raw = JSON.stringify(data);
  const restored = inspectBackup(set, raw, 151000000);
  const { view } = restored;
  assert.deepEqual(restored.counts, { assessments: 150, rounds: 1350, plans: 150, reports: 0 });
  assert.equal(view.cycle.points.length, 150);
  const duel = view.cycle.points.map(pt => pt.items.find(item => item.ability === 'duel'));
  assert.equal(duel[0].value, 80);
  assert.equal(duel[23].delta, -30);
  assert.equal(duel[24].delta, 0);
  assert.equal(view.cycle.completed, 1);
  assert.equal(view.cycle.seconds, 38);
  assert.deepEqual(view, createSession()(set, raw, { type: 'read' }, 151000000).view);
  assert.equal(restored.raw, raw);
});

test('backups still reject corrupt early rounds, order and cross-scene evidence', () => {
  const raw = history(24);
  for (const corrupt of [
    d => { d.rounds[2].end = null; },
    d => { [d.rounds[9], d.rounds[10]] = [d.rounds[10], d.rounds[9]]; },
    d => { d.diagnoses[3].roundIds[1] = d.rounds[5].id; },
    d => { d.completions[3].roundId = d.rounds[8].id; },
  ]) {
    const copy = JSON.parse(raw);
    corrupt(copy);
    assert.throws(() => inspectBackup(set, JSON.stringify(copy)), /备份损坏/);
  }
});

test('reusing ids after a restore never carries over another profile’s scores or durations', () => {
  const session = createSession();
  const raw = history(12);
  const copy = JSON.parse(raw);
  copy.completions.at(-1).seconds = 19;
  for (const row of copy.rounds) if (row.phase === 'scored') row.hits = 4;
  const read = backup => session(set, null, { type: 'restore', backup }, 13000000).view.cycle;
  const first = read(raw);
  const second = read(JSON.stringify(copy));
  assert.equal(first.seconds, 38);
  assert.equal(second.seconds, 19);
  assert.equal(first.points[0].items[1].value, 80);
  assert.equal(second.points[0].items[1].value, 40);
  assert.deepEqual(read(raw), first);
});
