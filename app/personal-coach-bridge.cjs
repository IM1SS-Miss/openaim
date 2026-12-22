const { catalog, practice } = require('./personal-coach-scenes.cjs');

// Serialized into both Web scorers. Keep this closure independent of Node and the DOM.
function motionCounter() {
  let sampled = 0, still = 0, stillHits = 0, releases = 0, rolling = 0;
  // Bound the worker message even for long workshop rounds. Aggregates continue
  // over the entire round. No target coordinates or key history are retained.
  const rows = [];
  let affectedTicks = 0, lastEffectTick = -1, effectSamplesValid = true;
  let lastTick, movingInput = false, pending = false;
  let complete = true, firstHits = 0, movingHits = 0;
  return {
    frame(state, input, dt) {
      if (!Number.isSafeInteger(state.tick) || (lastEffectTick >= 0 && state.tick !== lastEffectTick + 1)) {
        effectSamplesValid = false;
      }
      if (state.player?.nearsight === 1 || state.player?.blindUntil > state.tick * dt) affectedTicks++;
      lastEffectTick = state.tick;
      const v = state.player?.velocity;
      const valid = Number.isSafeInteger(state.tick) && Number.isFinite(v?.x) && Number.isFinite(v?.y) &&
        Number.isFinite(input.strafe) && Number.isFinite(input.forward);
      if (!valid || (lastTick !== undefined && state.tick !== lastTick + 1)) complete = false;
      const neutral = valid && input.strafe === 0 && input.forward === 0;
      // A reversal, interrupted sequence or resumed movement cancels a pending first shot.
      pending = neutral && state.tick === lastTick + 1 && (pending || movingInput);
      movingInput = valid && !neutral && (v.x !== 0 || v.y !== 0);
      lastTick = valid ? state.tick : undefined;
    },
    shot(event, state, hit) {
      const v = state.player?.velocity;
      const sameTick = Number.isSafeInteger(event.tick) && event.tick >= 0 && event.tick === state.tick;
      if (rows.length < 1024) {
        const speed = sameTick && Number.isFinite(v?.x) && Number.isFinite(v?.y) ? Math.hypot(v.x, v.y) : null;
        const spread = Number.isFinite(event.spreadDeg) && event.spreadDeg >= 0 ? event.spreadDeg : null;
        rows.push({ tick: sameTick ? event.tick : null, speed, spread, first: sameTick && pending,
          hit: !!hit, part: hit ? event.hitPart : null, target: hit?.id ?? null, born: hit?.bornTick ?? null });
      }
      if (sameTick && Number.isFinite(v?.x) && Number.isFinite(v?.y)) {
        sampled++;
        const stopped = v.x === 0 && v.y === 0;
        if (stopped) { still++; if (hit) stillHits++; }
        if (pending) {
          releases++;
          if (hit) firstHits++;
          if (!stopped) { rolling++; if (hit) movingHits++; }
        }
      }
      pending = false;
    },
    summary() { return { sampled, still, stillHits, releases, rolling }; },
    first() { return complete && sampled ? { total: releases, moving: rolling, hits: firstHits, movingHits } : null; },
    details() { return rows.slice(); },
    affectedTicks() { return effectSamplesValid ? affectedTicks : null; },
  };
}

// Adapt both copies at serve time. If an upstream anchor moves, leave gameplay intact.
// The Web scorer runs either in the page or a Worker. Keep its evidence on the
// internal completion callback, never on the workshop record returned by Ll.
const engineHooks = [
  ['function av(e){', `function av(e){const newMotion=(${motionCounter});let coachWeapon=null,coachMotion=newMotion();`],
  ['observe(E,y,_){p=E.tick,m(E,_);', 'observe(E,y,_){p=E.tick,m(E,_);coachMotion.frame(E,_,ve);'],
  ['l.shots++;const _=E.hitActorId',
    'l.shots++;const gun=y.player?.weapon??e.rules.weapon;coachWeapon=coachWeapon&&coachWeapon!==gun?"mixed":gun;const _=E.hitActorId'],
  ['if(_&&(l.hits++,t.get(_.templateId)',
    'coachMotion.shot(E,y,_);if(_&&(l.hits++,t.get(_.templateId)'],
  ['reset(){l=yi(),', 'reset(){coachWeapon=null;coachMotion=newMotion();l=yi(),'],
  ['result(){return{...l,killLog:',
    'coach(){return {motion:coachMotion.summary(),first:coachMotion.first(),rows:coachMotion.details(),affectedTicks:coachMotion.affectedTicks(),cageFallback:e.props?.some(p=>p.kind==="smoke"&&p.agent==="cypher")===true,tickSeconds:ve,noFire:__tnf,weapon:coachWeapon,map:e.environment?.map,scenario:e.meta?.id,scoring:s,actors:e.actors.length,spawners:e.spawners?.length}},result(){return{...l,killLog:'],
  ['?.(Ve.result(),{endReason:F', '?.({...Ve.result(),coach:Ve.coach()},{endReason:F'],
  ['function me(G,ge=null,qe=null){',
    'let coachToken;function me(G,ge=null,qe=null){coachToken=globalThis.__aimCoachRun?.bindScene(qe);'],
  ['Ll(pn,wt,ge)', '(globalThis.__aimCoachRun?.capture??(x=>x))(Ll(pn,wt,ge),G,coachToken)', 2],
  // A coach launch ends at one result screen, even if normal drills automatically restart.
  ['autoRestartOnDeath:He(autoRestartOnDeath),autoRestartOnWin:He(autoRestartOnWin)',
    'autoRestartOnDeath:{get current(){return !globalThis.__aimCoachRun&&autoRestartOnDeath.value}},autoRestartOnWin:{get current(){return !globalThis.__aimCoachRun&&autoRestartOnWin.value}}'],
];
function adaptEngine(source) {
  for (const [from, to, count = 1] of engineHooks) {
    if (source.split(from).length !== count + 1) return source;
  }
  for (const [from, to] of engineHooks) source = source.replaceAll(from, to);
  // The normal result callback has the pre-aim report. Silent restarts must
  // not leave an evidence panel for the next round.
  const finish = 'qt.value(hn),C.value=null';
  if (source.split(finish).length === 2) source = source.replace(finish,
    'globalThis.__aimRoundEvidence?.capture(hn,G,gt,!!Ht.value),qt.value(hn),C.value=null');
  return source;
}
function adaptView(source) {
  const anchor = 'window.dispatchEvent(new CustomEvent("aim-local-result",';
  return source.replace(anchor, 'globalThis.__aimCoachRun?.settle(record,state,source,eligible);globalThis.__aimRoundEvidence?.settle(record,source,eligible);' + anchor);
}

// Keep only aggregate counts for this results screen. Never infer input timing or
// accuracy recovery from a velocity sample at the end of a simulation tick.
function shotMotion({ sampled, still, stillHits, releases, rolling }, shots, hits) {
  if (![sampled, still, stillHits, shots, hits].every(x => Number.isSafeInteger(x) && x >= 0) ||
      !shots || sampled !== shots || still > shots || stillHits > still ||
      stillHits > hits || hits - stillHits > shots - still) return null;
  const result = { still, stillHits, moving: shots - still, movingHits: hits - stillHits };
  if (Number.isSafeInteger(releases) && releases > 0 && Number.isSafeInteger(rolling) &&
      rolling >= 0 && rolling <= releases && rolling <= result.moving && releases - rolling <= still) {
    result.firstShots = { releases, rolling };
  }
  return result;
}

// Native evidence is supplied by the host's verified recording in main.js.
function resultFor(set, input, build) {
  const { evidence, settings, ...result } = input;
  const entry = [...catalog, ...practice].find(x => x.reviewed && x.shareCode === result.shareCode);
  const native = result.engine === 'native';
  if (!entry || !evidence || (native && (!evidence.nativeBuild || !evidence.nativeRules)) ||
      (!native && result.engine !== 'web')) throw new Error('缺少对应引擎的训练证据');
  const doc = JSON.parse(set.scenes[entry.shareCode].doc);
  if (evidence.map !== doc.environment.map || evidence.scenario !== doc.meta.id ||
      evidence.scoring !== doc.rules.scoring || evidence.actors !== doc.actors.length ||
      evidence.spawners !== doc.spawners.length) throw new Error('实际场景与目录不同，请还原场景');
  const observed = settings && typeof settings.crosshair === 'string' && settings.crosshair &&
    typeof settings.resolution === 'string' && settings.resolution && settings.display &&
    Number.isFinite(settings.sensitivity) && settings.sensitivity > 0 &&
    Number.isFinite(evidence.durationSec) && evidence.durationSec > 0 && evidence.weapon;
  const snapshot = observed ? {
    engine: result.engine, build: native ? build + '/' + evidence.nativeBuild : build, weapon: evidence.weapon,
    rulesVersion: native ? `native-v1:${doc.schemaVersion}:${entry.sceneHash}:${evidence.nativeRules}` : `web-v1:${doc.schemaVersion}:${entry.sceneHash}`,
    targetProfile: entry.targetProfile, durationSec: evidence.durationSec, sensitivity: settings.sensitivity,
    resolution: settings.resolution, crosshair: settings.crosshair, settingsVersion: `${result.engine}-v1:${settings.display}`,
    stable: settings.stable === true,
  } : null;
  if (native) return { ...result, snapshot, motion: null, first: null };
  const motion = shotMotion(evidence.motion ?? {}, result.shots, result.hits);
  const f = evidence.first;
  let first = null;
  if (motion && f && f.total === evidence.motion.releases && f.moving === evidence.motion.rolling &&
      [f.total, f.moving, f.hits, f.movingHits].every(x => Number.isSafeInteger(x) && x >= 0) &&
      f.moving <= f.total && f.movingHits <= f.moving && f.movingHits <= motion.movingHits &&
      f.moving - f.movingHits <= motion.moving - motion.movingHits &&
      f.hits >= f.movingHits && f.hits - f.movingHits <= motion.stillHits &&
      f.total - f.moving >= f.hits - f.movingHits &&
      f.total - f.moving - (f.hits - f.movingHits) <= motion.still - motion.stillHits) {
    first = { version: 1, total: f.total, moving: f.moving, hits: f.hits, movingHits: f.movingHits };
  }
  return { ...result, snapshot, motion, first };
}
module.exports = { adaptEngine, adaptView, resultFor };
