const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { adaptBehavior, adaptRenderer } = require('../app/bot-motion.cjs');

const sources = ['next/js/', '_assets/r20261021-1/next/js/'];
const read = file => fs.readFileSync(path.join(__dirname, '..', 'app/site', file), 'utf8');

for (const dir of sources) {
  test(dir + 'short stops wait for stand-up and retain flash and movement options', () => {
    const source = read(dir + 'BiMsX6Xn.js');
    const code = adaptBehavior(source);
    assert.notEqual(code, source);
    assert.equal(adaptBehavior(code), code);
    const changed = source.replace('const s=e.combatHold===1;if(r.index', 'const s=false;if(r.index');
    assert.equal(adaptBehavior(changed), changed);
    const start = code.indexOf('const rN={init(n,e,t){const i=e.behavior.cross');
    const end = code.indexOf(',sN={init', start);
    const calls = [];
    const ctx = { iN: () => -1, nN: () => 4, il: () => calls.push('move'),
      hA: () => ({}), U0: () => calls.push('flash') };
    const { update, stopped } = vm.runInNewContext(code.slice(0, code.indexOf(source.slice(0, 44))) + '\n' + code.slice(start, end) +
      ';({update:rN.update,stopped:stoppedForCrouch})', ctx);
    const cross = { index: 1, speed: 0, pauseUntil: 1 };
    const crouch = { still: true, born: 3, low: true, amount: 0.8 };
    const actor = { alive: true, bornTick: 3, behavior: { cross, studioCrouch: crouch } };
    const step = () => update({ waypoints: [0, 1] }, actor, { elapsed: 1 }, 1 / 128);
    assert.equal(stopped(actor, 0.9), true);
    assert.equal(stopped(actor, 1), false);
    cross.speed = 0.001;
    assert.equal(stopped(actor, 0.9), false);
    cross.speed = 0;
    cross.pendingFlash = 1;
    step();
    assert.deepEqual(calls, ['flash']);
    step();
    crouch.low = false;
    step();
    assert.deepEqual(calls, ['flash']);
    crouch.amount = 0;
    step();
    crouch.amount = 1;
    crouch.still = false;
    step();
    crouch.still = true;
    actor.bornTick++;
    step();
    assert.deepEqual(calls, ['flash', 'move', 'move', 'move']);
  });

  test(dir + 'a respawn clears the old pose blend but leaves earlier frame snapshots intact', () => {
    const src = read(dir + 'CnrSARj_.js');
    const code = adaptRenderer(src);
    assert.notEqual(code, src);
    assert.equal(adaptRenderer(code), code);
    const start = code.indexOf('function aimDirBlend(');
    const end = code.indexOf('const smooth=', start);
    const begin = vm.runInNewContext('(' + code.slice(start, end) + '})');
    const first = { bornTick: 5 };
    const history = [{}];
    const skin = { __aimFade: {}, posed: 'crouch', __aimPresentedRing: { cur: history[0], list: history } };
    const entry = { mesh: { skin } };
    begin(entry, first);
    assert.equal(skin.posed, null);
    const fade = skin.__aimFade = {};
    entry.__aimSmooth = { jump: true };
    begin(entry, first);
    assert.equal(skin.__aimFade, fade);
    begin(entry, { bornTick: 6 });
    assert.equal(skin.__aimFade, null);
    assert.equal(entry.__aimSmooth, null);
    assert.equal(skin.__aimPresentedRing.cur, null);
    assert.equal(skin.__aimPresentedRing.list, history);
  });
}

test('presented hitboxes use the displayed pose, survive pooling, and respect respawn and rewind', async () => {
  const p = await import('../app/site/local/presented-hitboxes.mjs');
  const owner = {};
  const actor = { id: 7, bornTick: 3, templateId: 'bot', position: { x: 9, y: 0, z: 0 } };
  const shot = (a = actor) => p.presentedTargetsForShot([a], x => ({ ...x }));
  const show = (tick, x) => {
    const f = p.beginPresentedFrame(owner, tick);
    f.camera = { x, y: 1.5, z: 0 };
    const buffer = new Float32Array([x]);
    p.addPresentedTarget(f, actor, { x, y: 0, z: 0 }, 1, buffer);
    p.finishPresentedFrame(f);
    buffer[0] = -1;
    return f.at;
  };
  try {
    const at = show(100, 2);
    const targets = shot();
    assert.equal(targets[0].actor, actor);
    assert.equal(targets[0].pose.position.x, 2);
    assert.equal(targets[0].pose.__aimPresentedHitboxPose[0], 2);
    assert.equal(shot({ ...actor, bornTick: 8 })[0].pose.position.x, 9);
    assert.equal(shot({ ...actor, templateId: 'other' })[0].pose.position.x, 9);
    p.markPresentedPress(at);
    show(4, 5);
    const next = shot();
    assert.equal(next[0].pose.position.x, 5);
    assert.equal(next.__aimPresentedOrigin.x, 5);
    assert.equal(actor.position.x, 9);
  } finally { p.clearPresentedFrames(owner); }
  assert.equal(shot()[0].pose.position.x, 9);
});
