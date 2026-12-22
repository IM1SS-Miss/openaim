const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { adaptLoop, adaptViewmodel, weaponClock, paintAction } = require('../app/weapon-feedback.cjs');
const { adaptEngine } = require('../app/personal-coach-bridge.cjs');
const { weapons } = require('../native/data/rulesets/upstream-weapons.json');
const { inventory } = require('./training-assets.cjs');

const dt = 1 / 128;
const ticks = { vandal: 128, phantom: 128, sheriff: 128, operator: 192 };
const read = name => fs.readFileSync(path.join(__dirname, '..', 'app/site', name), 'utf8');
const sources = ['next/js/', '_assets/r20261021-1/next/js/'];

test('four action timers use simulation ticks, preserve pause, and clear on cancellation or completion', async () => {
  const { wireValue } = await import('../app/site/local/worker-game-wire.mjs');
  for (const [id, draw] of Object.entries(ticks)) {
    const ammo = {}, screen = {};
    const seconds = weapons.find(x => x.id === id).reloadSeconds;
    const update = (tick, start, reloadSince = null, knife = 0) => {
      weaponClock(ammo, { tick, player: { equipTick: start, knife }, reloadSince }, id, dt, draw, seconds);
      Object.assign(screen, wireValue(ammo));
      return screen.action;
    };
    assert.equal(update(0), '');
    assert.equal(update(100, 100), 'equip');
    assert.equal(screen.actionTenths, id === 'operator' ? 15 : 10);
    assert.equal(update(99 + draw, 100), 'equip');
    assert.equal(screen.actionTenths, 1);
    assert.equal(update(100 + draw, 100), '');
    assert.equal(update(350, 100, 0), 'reload');
    assert.equal(update(351, 100, dt), 'reload');
    const saved = { ...screen };
    update(351, 100, dt);
    assert.deepEqual(screen, saved);
    assert.equal(update(352, 352, null, 1), '');
    assert.equal(screen.actionProgress, 0);
    assert.equal(update(353, 353), 'equip');
    assert.equal(screen.actionProgress, 0);
    const end = Math.ceil(seconds / dt);
    assert.equal(update(600 + end - 1, 353, (end - 1) * dt), 'reload');
    assert.equal(screen.actionTenths, 1);
    assert.equal(update(600 + end, 353), '');
    assert.equal(screen.actionTenths, 0);
  }
  const ammo = { action: 'reload', actionProgress: 0.2 };
  weaponClock(ammo, { tick: 0, player: { equipTick: 0 } }, 'classic', dt, 96, 2);
  assert.equal(ammo.action, '');
});

test('HUD restores the reload label and removes time after switching or resuming', () => {
  const label = { dataset: {}, textContent: 'Reloading' };
  const classes = new Set();
  const root = { dataset: {}, querySelector: () => label, classList: {
    contains: key => classes.has(key), toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
  } };
  paintAction(root, { action: 'equip', actionTenths: 15 });
  assert.equal(label.textContent, 'Equipping');
  assert.equal(label.dataset.remaining, '1.5s');
  label.textContent = '装备中';
  paintAction(root, { action: 'equip', actionTenths: 4 });
  assert.equal(label.textContent, '装备中');
  paintAction(root, { action: 'reload', actionTenths: 23 });
  assert.equal(label.textContent, 'Reloading');
  assert.equal(label.dataset.remaining, '2.3s');
  paintAction(root, {});
  assert.equal(label.dataset.remaining, '');
  assert.equal(classes.size, 0);
});

test('both loops release interrupted reload ADS blocks and preserve independent locks and coach evidence', () => {
  for (const dir of sources) {
    const source = adaptEngine(read(dir + 'OkAdunfX.js'));
    const loop = adaptLoop(source);
    assert.notEqual(loop, source);
    assert.equal(adaptLoop(loop), loop);
    assert.ok(loop.includes('__aimCoachRun?.capture'));
    const drift = source.replace('t.ammo.current.knife=', 'unknown.knife=');
    assert.equal(adaptLoop(drift), drift);
    const body = loop.match(/se\.setZoomBlocked\(Mt>0\),se\.setEquipZoomBlocked\(.*?\),Mt>0/)[0];
    const reload = loop.match(/const he=Math\.max\(0,Ro\(Ye\(\)\)\.reloadSeconds-Ae\.reloadSince\);[^}]+/)[0];
    const gun = loop.slice(loop.indexOf('function timedGun('), loop.indexOf('function weaponClock('));
    const evaluate = vm.runInNewContext(gun + '(id,age,other,draw,dt)=>{' +
      'let Mt=other,locked=false,held=false;const ve=dt,de={},Ae={reloadSince:age},Ye=()=>id,' +
      'Ro=()=>({reloadSeconds:3.7}),hs=()=>Ae,__aimEquipBlocksADS=()=>draw,' +
      'se={setZoomBlocked:x=>locked=x,setEquipZoomBlocked:x=>held=x};' +
      'if(age!==null){' + reload + '}' + body + ';return {Mt,blocked:locked||held}}');
    const before = evaluate('operator', 0.1, 0, false, dt);
    assert.equal(before.blocked, true);
    assert.equal(before.Mt, 0);
    assert.equal(evaluate('vandal', null, before.Mt, true, dt).blocked, true);
    assert.equal(evaluate('vandal', null, before.Mt, false, dt).blocked, false);
    assert.equal(evaluate('vandal', null, 4, false, dt).blocked, true);
    assert.ok(evaluate('classic', 0.1, 0, false, dt).Mt > 0);
  }
});

test('authored arms and gun reload tracks share normalized time and preserve explicit skin timing', () => {
  const models = inventory().weapons;
  for (const dir of sources) {
    const src = read(dir + 'DXHU7cEs.js');
    const view = adaptViewmodel(src);
    assert.notEqual(view, src);
    assert.equal(adaptViewmodel(view), view);
    const start = view.indexOf('const reloadSeconds=rifleMotion?.reloadSeconds');
    const sample = view.slice(start, view.indexOf('const spare=', start));
    const play = vm.runInNewContext('(bz, duration, rifleMotion)=>{' +
      'const bK=bz.reloadSince, standardReload=false,J={},a9={},ad={},out=[];' +
      'const track={duration,sample:t=>out.push(t)},aA={armsReload:track,gunReload:track};' +
      sample + 'return out;}');
    for (const [name, model] of Object.entries(models)) {
      const full = model.main.animations.armsReload.seconds;
      const duration = Math.ceil(weapons.find(w => w.label === name).reloadSeconds / dt) * dt;
      const frame = { reloadSince: duration / 2 - dt / 2, renderTickFraction: dt / 2, trainingReloadSeconds: duration };
      assert.deepEqual([...play(frame, full)], [full / 2, full / 2]);
      assert.deepEqual([...play(frame, full, { reloadSeconds: duration * 2 })], [full / 4, full / 4]);
    }
  }
});
