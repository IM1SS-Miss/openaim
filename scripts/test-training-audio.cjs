const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { adaptAudio, enemyPan } = require('../app/training-audio.cjs');
const { adaptLoop } = require('../app/weapon-feedback.cjs');
const { adaptEngine } = require('../app/personal-coach-bridge.cjs');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'app', file), 'utf8');

test('listener-relative pan rotates with yaw and includes actor offsets without hard-panning', () => {
  const player = { yaw: 0, position: { x: 5, z: 3 } };
  const actor = { position: { x: 3, z: 3 } };
  assert.equal(enemyPan(player, actor), -0.85);
  actor.offset = { x: 4 };
  assert.equal(enemyPan(player, actor), 0.85);
  player.yaw = Math.PI;
  assert.equal(enemyPan(player, actor), -0.85);
  player.yaw = Math.PI / 2;
  actor.position = { x: 1, z: 1 };
  assert.equal(enemyPan(player, actor), 0.85);
  assert.equal(enemyPan(player, null), 0);
  assert.equal(enemyPan(player, player), 0);
  assert.equal(enemyPan(player, { position: { x: NaN, z: 1 } }), 0);
});

test('worker keeps nearest directional cues, preserves hurt coalescing and separates resets', async () => {
  const { createAudioBatch } = await import('../app/site/local/worker-audio-batch.mjs');
  const batches = [], jobs = [];
  const batch = createAudioBatch(x => batches.push(x.calls), task => jobs.push(task));
  const send = (method, ...args) => batch.push({ domain: 'audio', method, args });
  send('playEnemyFire', 20, 'vandal', -0.7);
  send('playHurt');
  send('playEnemyFire', 5, 'vandal', -0.4);
  send('playEnemyFire', 10, 'vandal', 0.8);
  send('playEnemyFire', 12, 'vandal', 0.6);
  send('playHurt');
  send('playEnemyFire', 10, 'phantom', 0.3);
  send('clearEnemyShots');
  send('playEnemyFire', 8, 'vandal', -0.5);
  assert.equal(jobs.length, 1);
  batch.flush();
  jobs[0]();
  assert.equal(batches.length, 1);
  const calls = batches[0];
  assert.deepEqual(calls.map(x => x.method), ['playEnemyFire','playHurt','playEnemyFire','playEnemyFire','clearEnemyShots','playEnemyFire']);
  assert.deepEqual(calls[0].args, [5,'vandal',-0.4,1 / Math.sqrt(2)]);
  assert.deepEqual(calls[2].args, [10,'vandal',0.8,1 / Math.sqrt(2)]);
  assert.equal(calls[3].args[3], 1);
  assert.deepEqual(calls[5].args, [8,'vandal',-0.5,1]);
  send('playEnemyFire', 11);
  send('playEnemyFire', 6);
  jobs[1]();
  assert.equal(batches[1].length, 1);
  assert.equal(batches[1][0].args[0], 6);
});

for (const folder of ['site/next/js', 'site/_assets/r20261021-1/next/js']) {
  test(folder + ' enemy bus honours gain, fallback, mute and repeated cleanup', () => {
    const src = adaptLoop(adaptEngine(read(folder + '/OkAdunfX.js')));
    const code = adaptAudio(src);
    assert.notEqual(code, src);
    assert.equal(adaptAudio(code), code);
    assert.ok(code.includes('enemyPan(Ae.player,Be)'));
    assert.ok(code.includes('weaponClock(t.ammo.current'));
    assert.ok(code.includes('__aimRoundEvidence?.capture'));
    const drift = src.replace('re.playEnemyFire(', 'other.playEnemyFire(');
    assert.equal(adaptAudio(drift), drift);
    const start = code.indexOf('playEnemyFire(distance');
    const end = code.indexOf('warmGridTargetSound(){', start);
    const timers = new Set(), nodes = [], fallback = [];
    const make = () => {
      const node = { connect(to) { this.to = to; }, disconnect() { this.disconnected = true; },
        gain: { setValueAtTime(value) { node.level = value; } },
        pan: { setValueAtTime(value) { node.side = value; } } };
      nodes.push(node);
      return node;
    };
    const context = { currentTime: 0, createGain: make, createStereoPanner: make };
    const master = {};
    const audio = vm.runInNewContext('new (class {' + code.slice(start,end) + '})()', {
      jp: d => 0.7 / (1 + d / 14), __aimWarmBotWeapon() {}, __aimPlayBotWeapon: () => false,
      z0: x => x, xl: (_, voice, weapon) => fallback.push(weapon),
      __aimRecordingClock: { setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn) },
    });
    audio.ensure = () => null;
    audio.playEnemyFire(7, 'sheriff', -0.2);
    assert.equal(nodes.length, 0);
    audio.ensure = () => ({ context, master });
    audio.playEnemyFire(14, 'sheriff', -0.3);
    assert.equal(nodes[0].level, 0.35);
    assert.equal(nodes[0].to.side, -0.3);
    assert.equal(nodes[1].to, master);
    delete context.createStereoPanner;
    audio.playEnemyFire(28, 'operator', 0.7);
    assert.equal(nodes[2].to, master);
    assert.ok(nodes[2].level < nodes[0].level);
    assert.deepEqual(fallback, ['sheriff', 'operator']);
    const tail = [...timers][0];
    tail();
    audio.clearEnemyShots();
    audio.clearEnemyShots();
    tail();
    assert.ok(nodes.every(n => n.disconnected));
    assert.equal(timers.size, 0);
    assert.equal(audio.enemyVoices.size, 0);
  });
}

test('late interruption cuts action voices, completed reload tails survive sparse updates', () => {
  const src = read('local-customization.js');
  const calls = [];
  const ctx = { window: { __aimSheriffSkin: 'kuronami-sheriff-test' }, addEventListener() {},
    kuronamiSheriffActions: new Map([['reload', { duration: 3 }]]),
    rifleBuffers: new Map(['vandal','phantom','operator'].map(id => ['default-' + id + '/reload', { duration: 5 }])),
    rifleVoices: new Map(), isLegion: () => false };
  const api = vm.runInNewContext(src.slice(src.indexOf('const sheriffActionVoices='),src.indexOf('function play(id, ctx')) +
    ';({updateRifleActions,updateKuronamiSheriff,resetWeaponActions})', ctx);
  const audio = { ensure: () => ({ context: {
    createBufferSource: () => ({ connect() {}, disconnect() {}, start() { calls.push(this); }, stop() { this.stopped = true; } }),
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
  } }) };
  for (const [id, duration] of [['vandal',2.5],['phantom',2.5],['operator',3.7],['sheriff',2.25]]) {
    api.resetWeaponActions();
    const update = (time, age) => id === 'sheriff' ?
      api.updateKuronamiSheriff(id,time,null,age,[],audio) : api.updateRifleActions(id,time,null,age,audio);
    update(0,0);
    const voice = calls.at(-1);
    assert.ok(voice.__aimSlot.includes('reload'));
    update(duration * .95, duration * .95);
    update(duration * .97, null);
    assert.ok(voice.stopped);
    update(10,0);
    const next = calls.at(-1);
    update(10 + duration + .01,null);
    assert.equal(next.stopped, undefined);
    api.resetWeaponActions();
    assert.ok(next.stopped);
  }
});
