'use strict';

// The Web camera looks along (-sin(yaw), -cos(yaw)) in the horizontal plane.
// Leave some sound in the opposite ear, including at a 90 degree bearing.
function enemyPan(player, actor) {
  if (!actor?.position || !player?.position) return 0;
  const dx = actor.position.x + (actor.offset?.x ?? 0) - player.position.x;
  const dz = actor.position.z + (actor.offset?.z ?? 0) - player.position.z;
  const length = Math.hypot(dx, dz);
  if (!Number.isFinite(length) || length < 1e-6 || !Number.isFinite(player.yaw)) return 0;
  const side = (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / length;
  return Math.max(-0.85, Math.min(0.85, side * 0.85));
}

// Serialized into the game audio class. The Worker sends only numbers and a
// weapon ID. Build nodes in the same context as the original bot firearm.
function playEnemyFire(distance, weapon = null, pan = 0, mix = 1) {
  const output = this.ensure();
  if (!output || !Number.isFinite(distance)) return;
  const { context, master } = output;
  const time = context.currentTime;
  const voice = context.createGain();
  const gain = Number.isFinite(mix) ? Math.max(0, Math.min(1, mix)) : 1;
  voice.gain.setValueAtTime(jp(distance) * gain, time);
  let stereo;
  if (Number.isFinite(pan) && pan !== 0 && typeof context.createStereoPanner === 'function') {
    stereo = context.createStereoPanner();
    stereo.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), time);
    voice.connect(stereo);
    stereo.connect(master);
  } else {
    voice.connect(master);
  }

  const active = this.enemyVoices ??= new Set();
  let timer;
  const disconnect = () => {
    if (!active.delete(disconnect)) return;
    __aimRecordingClock.clearTimeout?.(timer);
    voice.disconnect();
    stereo?.disconnect();
  };
  active.add(disconnect);
  timer = __aimRecordingClock.setTimeout(disconnect, 2000);
  const id = weapon ?? 'vandal';
  __aimWarmBotWeapon(id, context);
  if (!__aimPlayBotWeapon(context, voice, id, time)) xl(context, voice, z0(id), time);
}

function adaptAudio(source) {
  const call = 're.playEnemyFire(he.distance,yo.get(Be?.templateId??"")??"vandal")';
  const start = 'playEnemyFire(t,n=null){';
  const end = 'warmGridTargetSound(){';
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  if (first < 0 || last < first || last - first > 700) return source;
  const method = source.slice(first, last);
  if (!method.includes('__aimPlayBotWeapon(') || !method.endsWith('}')) return source;
  const hooks = [
    [method, playEnemyFire.toString().slice('function '.length) +
      'clearEnemyShots(){if(this.enemyVoices)for(const stop of this.enemyVoices)stop()}'],
    ['class qp{constructor(', enemyPan.toString() + '\nclass qp{constructor('],
    [call, call.slice(0, -1) + ',enemyPan(Ae.player,Be))'],
    ['function Ur(sw){', 'function Ur(sw){if(!sw)re.clearEnemyShots();window.__aimLocalAudio?.resetWeaponActions?.();'],
    ['dispose(){this.jettAudio.dispose();',
      'dispose(){this.clearEnemyShots();window.__aimLocalAudio?.resetWeaponActions?.();this.jettAudio.dispose();'],
    // Let the final hit ring out on the results screen. A restart or teardown
    // disconnects the shot bus even if its normal tail has not finished.
    ['(quiet?n.onRoundRecord:n.onRoundComplete)?.(',
      'window.__aimLocalAudio?.resetWeaponActions?.();(quiet?n.onRoundRecord:n.onRoundComplete)?.('],
  ];
  if (hooks.some(([anchor]) => source.split(anchor).length !== 2)) return source;
  for (const [anchor, replacement] of hooks) source = source.replace(anchor, () => replacement);
  return source;
}

module.exports = { adaptAudio, enemyPan };
