'use strict';
const { verify } = require('./training-assets.cjs');
const upstream = require('../native/data/rulesets/upstream-weapons.json');
const movement = require('../native/data/rulesets/upstream.json');
const names = ['Vandal', 'Phantom', 'Sheriff', 'Operator'];

function compare(weapons, motion, recovery) {
  const version = weapons.game_version.version;
  if (!version || [motion, recovery].some(x => x.game_version.version !== version)) {
    throw new Error('参考包版本不一致');
  }
  const comparisons = [];
  function field(name, key, local, reference, source) {
    if (!Number.isFinite(local) || (reference !== null && !Number.isFinite(reference))) {
      throw new Error('数值缺失或无效 ' + name + '/' + key);
    }
    const delta = reference === null ? null : Number((local - reference).toFixed(8));
    comparisons.push({ name, key, local, reference, source, delta,
      status: delta === null ? 'unknown' : delta === 0 ? 'match' : 'different' });
  }
  const pending = {};
  const base = motion.base_speeds.base_run_mps;
  field('player', 'baseRunMps', movement.base.maxSpeed, base, 'public_reported');
  for (const name of names) {
    const id = name.toLowerCase();
    const gun = upstream.weapons.find(w => w.id === id);
    const weapon = weapons.p0_target_four[name];
    const curves = recovery.p0_targets[name];
    if (weapon.displayName !== name || !gun || !curves) throw new Error('武器对应错误 ' + name);
    const stats = weapon.weaponStats;
    const hip = gun.hipFire;
    const api = (key, local, ref) => field(name, key, local, ref, 'public_snapshot');
    api('magazineSize', gun.magazineSize, stats.magazineSize);
    api('fireRatePerSecond', gun.fireRatePerSecond, stats.fireRate);
    api('reloadSeconds', gun.reloadSeconds, stats.reloadTimeSeconds);
    api('firstBulletDegrees', hip.error.curve[0][1], stats.firstBulletAccuracy);
    if (!Number.isFinite(stats.runSpeedMultiplier) || !Number.isFinite(base)) throw new Error('缺少移动倍率');
    field(name, 'runMps', movement.weaponRunSpeeds[id], base * stats.runSpeedMultiplier, 'derived');
    const bands = stats.damageRanges;
    if (bands.length !== gun.damageByDistance.length) throw new Error('距离段数量不一致 ' + name);
    for (const range of gun.damageByDistance) {
      const match = bands.find(x => x.rangeStartMeters === range.startMeters && x.rangeEndMeters === range.endMeters);
      if (!match) throw new Error('伤害距离区间不可比 ' + name);
      for (const [part, key] of [['head', 'headDamage'], ['body', 'bodyDamage'], ['legs', 'legDamage']]) {
        api(part + '@' + range.startMeters + '-' + range.endMeters + 'm', range[part], match[key]);
      }
    }
    // Compare knots, not interpolation or the actual distribution of bullet impacts.
    for (const [x, y] of hip.error.curve) {
      const knot = curves.gs_error_curve_deg?.find(p => p[0] === x);
      field(name, 'spreadKnot@' + x, y, knot ? knot[1] : null, 'third_party');
    }
    field(name, 'lastRecoveryKnotSeconds', hip.recovery.at(-1)[1], curves.gs_recovery_time_s, 'third_party');
    field(name, 'tapEfficiency', hip.tapEff, curves.gs_tap_efficiency, 'third_party');
    const trials = curves.requested_measured_curves_for_shots_1_2_3_5;
    pending[name] = [1, 2, 3, 5].filter(n => !trials.some(t =>
      t.shot_count === n && t.status === 'measured' && t.measured != null && t.sample_count > 0));
  }
  const summary = { match: 0, different: 0, unknown: 0 };
  for (const row of comparisons) summary[row.status]++;
  return { version, baseline: upstream.source.commit, summary, pendingRecoveryShots: pending,
    movementConflicts: motion.known_conflicts.map(x => x.topic), comparisons };
}

function calibration(dir) {
  if (!dir) throw new Error('请指定 supplement 目录');
  const keys = ['mechanics/weapons.json', 'mechanics/movement.json', 'mechanics/spray_recovery_curves.json'];
  const { docs } = verify(dir, keys);
  return compare(...keys.map(k => docs.get(k)));
}
if (require.main === module) {
  try {
    const report = calibration(process.argv[2]);
    console.log(JSON.stringify(report, null, 2));
    if (report.summary.different) process.exitCode = 2;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { compare, calibration };
