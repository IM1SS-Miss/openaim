'use strict';

// These helpers run in both copies of the Web loop. They have no Node dependencies.
function timedGun(id) {
  return id === 'vandal' || id === 'phantom' || id === 'sheriff' || id === 'operator';
}

function weaponClock(ammo, snapshot, weapon, dt, drawTicks, reloadSeconds) {
  // Worker output is merged with Object.assign. Clear fields even on a knife switch.
  ammo.action = '';
  ammo.actionTenths = 0;
  ammo.actionProgress = 0;
  if (!timedGun(weapon) || snapshot.player.knife === 1 || !Number.isSafeInteger(snapshot.tick) ||
      !Number.isFinite(dt) || dt <= 0) return;
  const reload = snapshot.reloadSince;
  const drawing = reload == null;
  const duration = drawing ? drawTicks : Math.ceil(reloadSeconds / dt);
  const start = snapshot.player.equipTick;
  if (drawing ? !Number.isSafeInteger(start) : !Number.isFinite(reload) || reload < 0) return;
  const elapsed = drawing ? snapshot.tick - start : Math.round(reload / dt);
  if (!(elapsed >= 0 && elapsed < duration && Number.isFinite(duration))) return;
  ammo.action = drawing ? 'equip' : 'reload';
  ammo.actionTenths = Math.ceil((duration - elapsed) * dt * 10 - 1e-9);
  ammo.actionProgress = elapsed / duration;
}

// The label is a separate text node so the application's translator can localize it.
function paintAction(root, ammo) {
  const drawing = ammo.action === 'equip';
  const next = drawing ? 'Equipping' : 'Reloading';
  const value = ammo.action ? (ammo.actionTenths / 10).toFixed(1) + 's' : '';
  const changed = root.classList.contains('is-equipping') !== drawing;
  if (changed || root.dataset.actionTime !== value) {
    root.classList.toggle('is-equipping', drawing);
    root.dataset.actionTime = value;
    const label = root.querySelector('.al-ammo-reload-txt');
    if (label) {
      if (changed) label.textContent = next;
      label.dataset.remaining = value;
    }
  }
}

function replaceOnce(source, changes) {
  if (changes.some(([anchor]) => source.split(anchor).length !== 2)) return source;
  for (const [anchor, replacement] of changes) source = source.replace(anchor, () => replacement);
  return source;
}

function adaptLoop(source) {
  if (source.includes('/* weapon-feedback-v1 */')) return source;
  const reloadLock = 'Mt=Math.max(Mt,Math.ceil(he/ve))';
  const clock = 't.ammo.current.knife=ce.player.knife===1';
  const label = 'f.classList.toggle("is-reloading",d.reloading)';
  const main = 'function Jy(e,t,n,s={}){';
  return replaceOnce(source, [
    [main, '/* weapon-feedback-v1 */\n' + [timedGun, weaponClock, paintAction].join('\n') + '\n' + main],
    // Replace only the reload contribution to Mt. Let the current snapshot clear
    // it on cancellation. Keep the independent detain and post-shot scope locks.
    [reloadLock, 'if(!timedGun(Ye()))' + reloadLock],
    ['se.setEquipZoomBlocked(__aimEquipBlocksADS()||!!globalThis.__aimNoGun)',
      'se.setEquipZoomBlocked(__aimEquipBlocksADS()||!!globalThis.__aimNoGun||(timedGun(Ye())&&hs(de).reloadSince!=null))'],
    [clock, clock + ';weaponClock(t.ammo.current,ce,ys,ve,hl(ys),$e)'],
    ['d.reloadProgress.toFixed(2)}/', 'd.reloadProgress.toFixed(2)}/${d.action}/${d.actionTenths}/${d.actionProgress?.toFixed(2)}/'],
    ['r.value=d.reloading?d.reloadProgress:0', 'r.value=d.action?d.actionProgress:d.reloading?d.reloadProgress:0'],
    [label, 'paintAction(f,d),' + label],
    ['reloadSince:ce.reloadSince,renderTickFraction:fe*ve',
      'reloadSince:ce.reloadSince,renderTickFraction:fe*ve,trainingReloadSeconds:ce.reloadSince!=null&&timedGun(Ye())?Math.ceil(Ro(Ye()).reloadSeconds/ve)*ve:null'],
  ]);
}

function adaptViewmodel(source) {
  // Use the full clip over the simulated magazine timer, including the fractional
  // frame. An explicit skin-specific clock continues to take priority.
  const clock = 'const reloadSeconds=rifleMotion?.reloadSeconds??';
  if (source.includes('bz.trainingReloadSeconds')) return source;
  return replaceOnce(source, [[clock, clock + 'bz.trainingReloadSeconds??']]);
}

module.exports = { adaptLoop, adaptViewmodel, weaponClock, paintAction };
