const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { summarize } = require('../app/round-evidence.js');
const { adaptEngine, adaptView } = require('../app/personal-coach-bridge.cjs');
const { read, set } = require('./personal-coach-fixture.cjs');
const record = { id: 'round', shareCode: 'code', sceneHash: 'version' };
const base = { shots: 0, hits: 0, coach: { rows: [], weapon: 'vandal' } };

test('tracking keeps zero coverage distinct from absent or impossible samples', () => {
  const track = (frames, covered) => summarize(record, { ...base, frames, covered,
    coach: { ...base.coach, scoring: 'tracking', noFire: true } });
  assert.equal(track(0, 0).tracking.pct, undefined);
  assert.equal(track(3, 4).tracking.pct, undefined);
  assert.equal(track(100, 0).tracking.pct, 0);
  assert.equal(track(4, 3).tracking.pct, 75);
  assert.equal(track(4, 3).noFire, true);
  assert.equal(summarize(record, { ...base, native: true }), null);
});

test('encounters exclude assisted states and malformed angles, first-hit times handle zero and misses', () => {
  const report = { encounters: [{ totalDeg: 4, hitMs: 0 }, { totalDeg: 2, hitMs: null },
    { totalDeg: 11, hitMs: 200 }, { totalDeg: 0 }, { totalDeg: 190 }, null,
    ...['blind','air','busy','together'].map(kind => ({ skip: { kind }, totalDeg: 90, hitMs: 600 }))] };
  const result = summarize(record, base, report, true);
  assert.equal(result.aided, true);
  assert.deepEqual(result.aim, { total: 10, valid: 4, angle: 3, hitCount: 2, delay: 100,
    excluded: { invalid: 2, blind: 1, air: 1, busy: 1, together: 1 } });
  assert.equal(summarize(record, base, { encounters: [] }).aim.angle, null);
  assert.equal(summarize(record, base).aim, undefined);
});

test('the retained prefix cannot claim complete movement coverage or contradict whole-round hits', () => {
  const coach = { rows: Array.from({ length: 1024 }, () => ({ hit: true, speed: 0 })) };
  assert.equal(summarize(record, { shots: 1025, hits: 10, coach }).valid, false);
  const data = summarize(record, { shots: 1025, hits: 1024, coach });
  assert.equal(data.valid, true);
  assert.equal(data.movement, undefined);
  assert.equal(summarize(record, { shots: 1023, hits: 1023, coach }).valid, false);
});

for (const dir of ['app/site/next/js/', 'app/site/_assets/r20261021-1/next/js/']) {
  test(dir + 'same-tick evidence follows counted hits, survives reset and excludes orbs', async () => {
    const src = adaptEngine(read(dir + 'OkAdunfX.js'));
    const start = src.indexOf('function av(e){');
    const doc = JSON.parse(set.scenes[set.items[0].shareCode].doc);
    const scorer = vm.runInNewContext(src.slice(start, src.indexOf('const Ha=180/Math.PI', start)) + ';av(doc)', {
      doc, mo: () => ({}), __aimTrackBlipReset() {}, ve: 1 / 128,
      yi: () => ({ shots: 0, hits: 0, path: 0, jerk: 0, killLog: [] }),
    });
    function step(tick, strafe, event, bornTick = 1) {
      scorer.observe({ tick, player: { weapon: 'vandal', velocity: { x: 3, y: 4 } },
        actors: [{ id: 8, bornTick, templateId: doc.actors[0].id, alive: true }] },
        event ? [{ kind: 'shot', tick, ...event }] : [], { strafe, forward: 0, mouseDx: 0, mouseDy: 0 });
    }
    step(1, 1);
    step(2, 0, { hitActorId: 8, hitPart: 'head', spreadDeg: 0 });
    step(3, 0, { hitActorId: 8, hitPart: 'body' }, 3);
    step(4, 0, { hitActorId: 99, tick: 2 });
    step(5, 0, { isoOrb: true });
    const { wireValue } = await import('../app/site/local/worker-game-wire.mjs');
    const data = summarize(record, wireValue({ ...scorer.result(), coach: scorer.coach() }));
    scorer.reset();
    assert.equal(scorer.coach().rows.length, 0);
    assert.equal(data.rows.length, 3);
    assert.deepEqual(data.movement, { sampled: 2, releases: 1, rolling: 1, hits: 1 });
    assert.equal(data.rows[0].speed, 5);
    assert.equal(data.rows[0].spread, 0);
    assert.equal(data.rows[0].part, 'head');
    assert.equal(data.rows[1].born, 3);
    assert.equal(data.rows[2].target, null);
    assert.equal(data.rows[2].speed, null);
    assert.equal(data.rows[2].tick, null);
    for (let i = 1; i <= 1025; i++) step(i, 0, {});
    assert.equal(scorer.coach().rows.length, 1024);
    assert.equal(scorer.result().shots, 1025);
  });

  test(dir + 'only a normal workshop result passes evidence to the matching result callback', () => {
    const src = adaptEngine(read(dir + 'OkAdunfX.js'));
    const view = adaptView(read(dir + 'Hwnlm6zD.js'));
    const calls = [];
    const context = {
      window: { dispatchEvent: () => {} }, CustomEvent: class {}, Boolean, coachToken: undefined,
      __aimRoundEvidence: { capture: (...args) => calls.push(['capture', ...args]),
        settle: (...args) => calls.push(['settle', ...args]) },
      Ll: () => record, up: () => ({}), In() {}, Tn: { value: () => null },
      Ki: () => true, j0: () => null, q0: () => null, Gt: { value: { workshop: record } },
    };
    for (const key of ['v','E','jn','$t','ue','ae','R','_','en','Kt','Fn','Jt','Yn','b','f','C','p','h','d','o','a','Ht']) {
      context[key] = { value: false };
    }
    const report = { encounters: [] };
    const local = view.slice(view.indexOf('function aimLocalRound('), view.indexOf('function mn(', view.indexOf('function aimLocalRound(')));
    const callbacks = src.slice(src.indexOf('function Ks(G,ge,qe,gt,zn)'), src.indexOf('function aimRecordQuiet('));
    const complete = vm.runInNewContext(local + '\nconst qt={value:r=>aimLocalRound(r,{sceneBrief:{value:{source:"workshop",workshop:r}}})};\n' + callbacks + ';Ks', context);
    complete(base, {}, null, report, null);
    assert.deepEqual(calls.map(c => c[0]), ['capture', 'settle']);
    assert.equal(calls[0][2], base);
    assert.equal(calls[0][3], report);
    assert.equal(calls[1][2], 'workshop');
    assert.equal(calls[1][3], true);
    assert.equal(calls[1][1].coach, undefined);
  });
}
