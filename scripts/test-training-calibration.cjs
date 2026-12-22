const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { adaptEngine, resultFor } = require('../app/personal-coach-bridge.cjs');
const { set, player, read, evidence } = require('./personal-coach-fixture.cjs');
const { compare } = require('./training-calibration.cjs');

function reference() {
  const game_version = { version: 'test' };
  const guns = require('../native/data/rulesets/upstream-weapons.json').weapons;
  const p0_target_four = {}, p0_targets = {};
  for (const name of ['Vandal', 'Phantom', 'Operator', 'Sheriff']) {
    const w = guns.find(x => x.label === name);
    p0_target_four[name] = { displayName: name, weaponStats: {
      magazineSize: w.magazineSize, fireRate: w.fireRatePerSecond, reloadTimeSeconds: w.reloadSeconds,
      firstBulletAccuracy: w.hipFire.error.curve[0][1], runSpeedMultiplier: w.baseRunSpeedMetersPerSecond / 6.75,
      damageRanges: w.damageByDistance.map(r => ({ rangeStartMeters: r.startMeters, rangeEndMeters: r.endMeters,
        headDamage: r.head, bodyDamage: r.body, legDamage: r.legs })).reverse(),
    } };
    p0_targets[name] = { gs_tap_efficiency: w.hipFire.tapEff, gs_error_curve_deg: w.hipFire.error.curve,
      gs_recovery_time_s: null, requested_measured_curves_for_shots_1_2_3_5: [{ shot_count: 1, status: 'estimated',
        measured: null, sample_count: 30 }] };
  }
  return [{ game_version, p0_target_four },
    { game_version, base_speeds: { base_run_mps: 6.75 }, known_conflicts: [] }, { game_version, p0_targets }];
}

test('calibration compares matching distance bands, never fills missing recovery with zero', () => {
  const args = reference();
  args[0].p0_target_four.Vandal.weaponStats.fireRate -= 1;
  const report = compare(...args);
  assert.equal(report.summary.unknown, 4);
  assert.equal(report.summary.different, 1);
  assert.equal(report.comparisons.find(x => x.status === 'different').delta, 1);
  assert.deepEqual(report.pendingRecoveryShots.Operator, [1, 2, 3, 5]);
  args[0].p0_target_four.Vandal.weaponStats.damageRanges[0].rangeEndMeters = 49;
  assert.throws(() => compare(...args), /区间/);
  args[2].game_version = { version: 'other' };
  assert.throws(() => compare(...args), /版本/);
});

test('both Web scorers group actual counted shots by same-tick horizontal velocity, then reset', () => {
  for (const path of ['app/site/next/js', 'app/site/_assets/r20261021-1/next/js']) {
    const src = adaptEngine(read(path + '/OkAdunfX.js'));
    const start = src.indexOf('function av(e){');
    const doc = JSON.parse(set.scenes[set.items[0].shareCode].doc);
    const scorer = vm.runInNewContext(src.slice(start, src.indexOf('const Ha=180/Math.PI', start)) + ';av(doc)', {
      doc, mo: () => ({}), __aimTrackBlipReset() {}, ve: 1 / 128,
      yi: () => ({ shots: 0, hits: 0, path: 0, jerk: 0, killLog: [] }),
    });
    const fire = (velocity, event) => scorer.observe({ tick: 8, player: { velocity, weapon: 'vandal' },
      actors: [{ id: 1, templateId: doc.actors[0].id, alive: true }] },
      [{ kind: 'shot', tick: 8, ...event }], { mouseDx: 20, mouseDy: 0 });
    fire({ x: 0, y: 0, z: 2 }, { hitActorId: 1 });
    fire({ x: 0, y: 0 }, { hitActorId: 99 });
    fire({ x: 0, y: -0.001 }, { hitActorId: 1 });
    fire({ x: 1, y: 0 }, {});
    fire({ x: 0, y: 0 }, { isoOrb: true });
    assert.equal(scorer.result().shots, 4);
    assert.equal(scorer.result().hits, 2);
    assert.deepEqual({ ...scorer.coach().motion }, { sampled: 4, still: 2, stillHits: 1, releases: 0, rolling: 0 });
    fire(null, {});
    fire({ x: Infinity, y: 0 }, {});
    fire({ x: 0, y: 0 }, { tick: 7 });
    assert.equal(scorer.coach().motion.sampled, 4);
    assert.equal(scorer.result().shots, 7);
    scorer.reset();
    assert.deepEqual({ ...scorer.coach().motion }, { sampled: 0, still: 0, stillHits: 0, releases: 0, rolling: 0 });
    const frame = (tick, strafe, x, shot = false) =>
      scorer.observe({ tick, player: { velocity: { x, y: 0 }, weapon: 'vandal' }, actors: [] },
        shot ? [{ kind: 'shot', tick }] : [], { strafe, forward: 0, mouseDx: 0, mouseDy: 0 });
    frame(1, 1, 5);
    frame(2, 0, 4, true);
    frame(3, 0, 3, true); // Same stop, second shot.
    frame(4, 1, 4);
    frame(5, 0, 1);
    frame(6, 0, 0, true);
    frame(7, 1, 5);
    frame(8, -1, 2, true); // Reversal without neutral input.
    frame(10, 0, 0, true); // Missing tick.
    frame(11, -1, -2);
    frame(12, 0, -1);
    frame(13, 1, 1, true); // Movement resumed before fire.
    assert.deepEqual({ ...scorer.coach().motion }, { sampled: 6, still: 2, stillHits: 0, releases: 2, rolling: 1 });
  }
});

function finish(p, patch = {}, planId) {
  const launch = p.act('launch', planId ? { planId, index: p.act('read').plan.index } : {});
  const input = evidence(launch);
  input.seconds = 30;
  input.evidence.motion = { sampled: 10, still: 7, stillHits: 5, ...patch };
  if (patch.weapon) input.evidence.weapon = patch.weapon;
  const result = resultFor(set, input, 'test');
  return p.act('finish', { token: launch.token, planId, index: launch.index, result });
}

test('feedback is transient, survives practice settlement, and never changes scores or history', () => {
  const p = player();
  p.act('start');
  const summary = { still: 7, stillHits: 5, moving: 3, movingHits: 1 };
  assert.deepEqual(finish(p, { releases: 4, rolling: 2 }).motion,
    { ...summary, firstShots: { releases: 4, rolling: 2 } });
  assert.equal(p.act('read').motion, undefined);
  assert.equal(p.saved().rounds[0].hits, 6);
  p.complete(i => ({ hits: i < 4 ? 3 : 8 }));
  const { plan } = p.act('plan', { budgetMin: 3, tired: true });
  assert.deepEqual(finish(p, {}, plan.id).motion, summary);
  assert.doesNotMatch(JSON.stringify(p.saved()), /stillHits|movingHits|motion/);
});

test('mixed weapons, partial velocity and inconsistent hit counts suppress movement feedback', () => {
  for (const patch of [{ weapon: 'mixed' }, { sampled: 9 }, { still: -1 }, { stillHits: 2 }, { stillHits: 7 }]) {
    const p = player();
    p.act('start');
    assert.equal(finish(p, patch).motion, undefined);
  }
});
