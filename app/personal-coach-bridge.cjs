const { catalog, practice } = require('./personal-coach-scenes.cjs');

// Adapt both copies at serve time. If an upstream anchor moves, leave gameplay intact.
// The Web scorer runs either in the page or a Worker. Keep its evidence on the
// internal completion callback, never on the workshop record returned by Ll.
const engineHooks = [
  ['function av(e){', 'function av(e){let coachWeapon=null;'],
  ['l.shots++;const _=E.hitActorId',
    'l.shots++;const gun=y.player?.weapon??e.rules.weapon;coachWeapon=coachWeapon&&coachWeapon!==gun?"mixed":gun;const _=E.hitActorId'],
  ['reset(){l=yi(),', 'reset(){coachWeapon=null;l=yi(),'],
  ['result(){return{...l,killLog:',
    'coach(){return {weapon:coachWeapon,map:e.environment?.map,scenario:e.meta?.id,scoring:s,actors:e.actors.length,spawners:e.spawners?.length}},result(){return{...l,killLog:'],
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
  return source;
}
function adaptView(source) {
  const anchor = 'window.dispatchEvent(new CustomEvent("aim-local-result",';
  return source.replace(anchor, 'globalThis.__aimCoachRun?.settle(record,state,source,eligible);' + anchor);
}

// Derive target identity from the actual Web scorer and the verified source.
function resultFor(set, input, build) {
  const { evidence, settings, ...result } = input;
  const entry = [...catalog, ...practice].find(x => x.reviewed && x.shareCode === result.shareCode);
  if (!entry || !evidence) throw new Error('缺少 Web 训练证据');
  const doc = JSON.parse(set.scenes[entry.shareCode].doc);
  if (evidence.map !== doc.environment.map || evidence.scenario !== doc.meta.id ||
      evidence.scoring !== doc.rules.scoring || evidence.actors !== doc.actors.length ||
      evidence.spawners !== doc.spawners.length) throw new Error('实际场景与目录不同，请还原场景');
  const observed = settings && typeof settings.crosshair === 'string' && settings.crosshair &&
    typeof settings.resolution === 'string' && settings.resolution && settings.display &&
    Number.isFinite(settings.sensitivity) && settings.sensitivity > 0 &&
    Number.isFinite(evidence.durationSec) && evidence.durationSec > 0 && evidence.weapon;
  const snapshot = observed ? {
    engine: 'web', build, weapon: evidence.weapon, rulesVersion: `web-v1:${doc.schemaVersion}:${entry.sceneHash}`,
    targetProfile: entry.targetProfile, durationSec: evidence.durationSec, sensitivity: settings.sensitivity,
    resolution: settings.resolution, crosshair: settings.crosshair, settingsVersion: `web-v1:${settings.display}`,
    stable: settings.stable === true,
  } : null;
  return { ...result, snapshot };
}
module.exports = { adaptEngine, adaptView, resultFor };
