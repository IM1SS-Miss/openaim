const { test } = require('node:test');
const assert = require('node:assert/strict');
const model = require('../app/personal-coach-model.cjs');

// localStorage semantics, isolated from the player's real profile.
function storage() {
  const entries = new Map();
  return { getItem: k => entries.get(k) ?? null, setItem: (k,v) => entries.set(k,String(v)), removeItem: k => entries.delete(k) };
}
function fixture() {
  const data = model.empty();
  data.scenes.push({ id: 's1', shareCode: 'ABC123', sceneHash: 'hash1', version: 1, mapId: 'ascent',
    ability: 'placement', difficulty: 'easy', reviewed: true });
  data.assessments.push({ id: 'base', protocolVersion: 1, startedAt: 1, state: 'completed', baselineId: null },
    { id: 'retest', protocolVersion: 1, startedAt: 3, state: 'completed', baselineId: 'base' });
  const snapshot = { engine: 'web', build: '1.6.2', weapon: 'vandal', rulesVersion: 'r1', targetProfile: 'fixed-1',
    durationSec: 60, sensitivity: 0.3, resolution: '1920x1080', crosshair: 'dot', settingsVersion: 'preset1', stable: true };
  const a = { id: 'A', source: 'web', createdAt: 2, assessmentId: 'base', sceneId: 's1', shareCode: 'ABC123',
    phase: 'scored', snapshot, end: 'time', eligible: true, hits: 0, shots: 10, reportedAccuracy: null };
  data.rounds.push(a, { ...structuredClone(a), id: 'B', createdAt: 4, assessmentId: 'retest', shots: 0 },
    model.legacyRound({ id: 'C', shareCode: 'ABC123', accuracy: 0 }));
  return data;
}
test('A/B/C: distinguish a measured zero, no shots and a legacy zero across reload', () => {
  const store = storage();
  model.save(store, fixture());
  const data = model.read(store);
  assert.deepEqual(data.rounds.map(r => {
    const m = model.accuracy(r);
    return [r.id, m.status, m.value, m.hits, m.shots, Boolean(model.trendKey(data, r.id))];
  }), [['A','observed',0,0,10,true], ['B','insufficient_sample',null,0,0,false],
    ['legacy:C','missing_legacy',null,null,null,false]]);
  assert.equal(data.rounds[2].reportedAccuracy, 0);
  assert.equal(model.comparable(data,'B','legacy:C'), false);
});
test('only matched, completed Web assessments can share a trend', () => {
  const data = fixture();
  Object.assign(data.rounds[1], { shots: 4, hits: 1 });
  assert.equal(model.accuracy(data.rounds[1]).value, 25);
  assert.ok(model.comparable(model.validate(data), 'A','B'));
  for (const change of [
    (r,d) => { d.assessments[1].protocolVersion++; }, (r,d) => { d.assessments[1].state = 'paused'; },
    r => { r.snapshot.sensitivity = 0.4; }, r => { r.snapshot.weapon = 'phantom'; },
    r => { r.snapshot.rulesVersion = 'r2'; }, r => { r.snapshot.stable = false; },
    r => { r.source = r.snapshot.engine = 'native'; }, r => { r.snapshot = null; },
    (r,d) => { r.end = null; d.assessments[1].state = 'active'; },
    (r,d) => { d.rounds.push({ ...r, id: 'scored' }); r.phase = 'warmup'; }, r => { r.eligible = null; },
    r => { r.hits = null; }, (r,d) => { d.scenes.push({ ...d.scenes[0], id:'s2', version:2 }); r.sceneId = 's2'; },
  ]) {
    const copy = structuredClone(data);
    change(copy.rounds[1], copy);
    assert.equal(model.comparable(model.validate(copy),'A','B'), false, String(change));
  }
});
test('legacy import never guesses hits, imports a replay or revives deleted records', () => {
  const row = { id:'old', shareCode:'ABC123', shots:3, accuracy:33.33, replay:'private', firstMoving:true };
  const r = model.legacyRound(row);
  assert.equal(r.hits, null);
  assert.equal(r.shots, 3);
  assert.equal('replay' in r || 'firstMoving' in r, false);
  assert.throws(() => model.legacyRound({ ...row, deletedAt: 10 }));
});
test('export, clear and explicit restore preserve links and leave unrelated data alone', () => {
  const data = fixture();
  data.rounds.push({ ...data.rounds[0], id:'training', phase:'practice', assessmentId:null });
  data.diagnoses.push({ id:'d', ruleVersion:'accuracy-v1', metric:'accuracy', confidence:'low',
    observation:'0/10', explanation:'limited sample', verify:'repeat', roundIds:['A'] });
  data.plans.push({ id:'p', version:1, diagnosisId:'d', budgetMin:10, goal:'placement', sceneId:'s1', rounds:1 });
  data.completions.push({ id:'c', planId:'p', roundId:'training', state:'completed', at:5 });
  const store = storage();
  store.setItem('al-workshop-runs-v1', 'original');
  const backup = model.exportData(data);
  model.restore(store, backup);
  assert.deepEqual(model.read(store), data);
  model.clear(store);
  assert.deepEqual(model.read(store), model.empty());
  assert.equal(store.getItem('al-workshop-runs-v1'), 'original');
  model.restore(store, backup);
  assert.deepEqual(model.read(store), data);
  data.completions.push({ ...data.completions[0], id: 'duplicate' });
  assert.throws(() => model.exportData(data), /completion round/);
  data.completions.pop();
  data.diagnoses[0].confidence = 'high';
  assert.throws(() => model.exportData(data), /single round confidence/);
  data.diagnoses[0].confidence = 'low';
  data.rounds[3].end = null;
  assert.throws(() => model.exportData(data), /completion state/);
  data.diagnoses[0].roundIds = ['legacy:C'];
  assert.throws(() => model.exportData(data), /diagnosis evidence/);
});
test('invalid backups fail before replacing valid history', () => {
  const store = storage();
  const before = model.exportData(fixture());
  model.restore(store, before);
  for (const change of [d => { d.schemaVersion++; }, d => { d.rounds[0].shots = -1; },
    d => { d.rounds[0].hits = 11; }, d => { d.rounds[0].trendEligible = true; },
    d => { d.rounds[0].snapshot.firstMoving = true; }, d => { d.rounds[0].id = 'B'; },
    d => { d.assessments[1].baselineId = 'retest'; }, d => { d.scenes = []; }]) {
    const d = fixture();
    change(d);
    assert.throws(() => model.restore(store, JSON.stringify(d)), TypeError);
  }
  assert.throws(() => model.restore(store, '{'), SyntaxError);
  assert.equal(model.exportData(model.read(store)), before);
});

test('unfinished rounds cannot close an assessment and write errors preserve the last good state', () => {
  const store = storage();
  const data = fixture();
  model.save(store, data);
  data.rounds[1].end = null;
  assert.throws(() => model.save(store, data), /unfinished assessment/);
  data.assessments[1].state = 'paused';
  store.setItem = () => { throw new Error('quota exceeded'); };
  assert.throws(() => model.save(store, data), /quota exceeded/);
  assert.deepEqual(model.read(store), fixture());
});
