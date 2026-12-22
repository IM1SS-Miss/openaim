const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { read, set } = require('./personal-coach-fixture.cjs');
const { adaptSimulation, adaptLoop } = require('../app/training-effects.cjs');
const { adaptEngine } = require('../app/personal-coach-bridge.cjs');
const { summarize } = require('../app/round-evidence.js');

for (const dir of ['app/site/next/js/', 'app/site/_assets/r20261021-1/next/js/']) {
  test(dir + 'weaker and blocked flashes cannot truncate an active blind, later expiry wins', () => {
    const src = read(dir + 'CnrSARj_.js');
    const sim = adaptSimulation(src);
    const loop = adaptLoop(read(dir + 'OkAdunfX.js'));
    assert.notEqual(sim, src);
    assert.equal(adaptSimulation(sim), sim);
    assert.equal(adaptLoop(loop), loop);
    const a = sim.indexOf('$.seconds>0&&eA+$.seconds>');
    const b = sim.indexOf(',G.push({tick:U,kind:"flash"', a);
    const c = loop.indexOf('he.agent!=="reyna"&&he.blocked!=="destroyed"&&');
    const d = loop.indexOf(',re.flash?.popped', c);
    assert.ok(a > 0 && b > a && c > 0 && d > c);
    const apply = vm.runInNewContext('(n,D,he,ve)=>{const $=he,eA=he.tick*ve;' +
      sim.slice(a,b) + ';' + loop.slice(c,d) + ';return D}');
    const player = {};
    let visual = apply(player, null, { tick: 128, seconds: 1.1 }, 1/128);
    for (const e of [{ tick: 140, seconds: .08 }, { tick: 142, seconds: 0, blocked: 'occluded' }]) {
      assert.equal(apply(player, visual, e, 1/128), visual);
      assert.equal(player.blindUntil, 2.1);
    }
    visual = apply(player, visual, { tick: 192, seconds: 1 }, 1/128);
    assert.equal(player.blindUntil, 2.5);
    assert.equal(visual.at + visual.seconds, player.blindUntil);
  });

  test(dir + 'vision duration counts simultaneous effects once, excludes end tick and resets', () => {
    const src = adaptEngine(read(dir + 'OkAdunfX.js'));
    const start = src.indexOf('function av(e){');
    const doc = JSON.parse(set.scenes[set.items[0].shareCode].doc);
    const score = vm.runInNewContext(src.slice(start, src.indexOf('const Ha=180/Math.PI', start)) + ';av(doc)', {
      doc, mo: () => ({}), __aimTrackBlipReset() {}, ve: 1 / 128, fc: e => e.seconds > 0,
      yi: () => ({ shots: 0, hits: 0, path: 0, jerk: 0, killLog: [], flashesFaced: 0, flashesBlinded: 0, flashBlindSeconds: 0 }),
    });
    const step = (tick, near) => score.observe({ tick, player: { blindUntil: 4/128, nearsight: near } },
      tick === 1 ? [{ kind: 'flash', seconds: 3/128 }] : [], { mouseDx: 0, mouseDy: 0 });
    for(let t=1;t<=5;t++) step(t,t===3 || t===4 ? 1 : 0);
    const summary = () => summarize({ id:'run', shareCode:'test' }, { ...score.result(),coach:score.coach() });
    assert.deepEqual(summary().vision, { faced:1, blinded:1, seconds:4/128 });
    step(7,0);
    assert.equal(summary().vision.seconds, null);
    score.reset();
    assert.equal(summary().vision, undefined);
  });
}

test('smoke sight timing respects the cast, short lifetime, fade and supported fallback without mutating the source', () => {
  const s = adaptSimulation(read('app/site/next/js/CnrSARj_.js'));
  const a = s.indexOf('const JQ={brimstone:');
  const b = s.indexOf('function pP(', a);
  const map = s.slice(s.indexOf('function webSmoke('),s.indexOf('/* bot-turn-cheap-v1 */'));
  const chunk = s.slice(a,b);
  const shape = s.slice(s.indexOf('function aQ('),s.indexOf('const SA=A=>Math.round'));
  const render = s.slice(s.indexOf('function Df(A){return(A??[]).filter'),s.indexOf('const pC=A=>A.team'));
  const api = vm.runInNewContext(map + shape + chunk + render + ';({make:SP,blocked:cC,render:Df})', {
    _C: 6, XA: 128, CA: {radius:3.35,normalOffset:.65}, iQ: [],rQ: [],
    Gg: (curve,x) => {
      const i = curve.findIndex(p => p[0] >= x);
      if (i === 0) return curve[0][1];
      const [a,b] = curve[i-1], [c,d] = curve[i];
      return b+(d-b)*(x-a)/(c-a);
    },
  });
  const node = { kind:'smoke',agent:'omen',at:.25,life:.1,position:{x:0,y:0,z:-5} };
  const [cloud] = api.make([node]);
  const blocked = t => api.blocked([cloud], t, { x:0,y:1,z:0 }, { x:0,y:1,z:-10 });
  assert.equal(blocked(cloud.bornTick-1), false);
  assert.equal(blocked(cloud.bornTick+1), true);
  assert.equal(blocked(cloud.bornTick+cloud.lifeTicks+31), true);
  assert.equal(blocked(cloud.bornTick+cloud.lifeTicks+33), false);
  const cage = { ...node, agent:'cypher',life:0 };
  assert.equal(api.make([cage])[0].spec.life,6.4);
  assert.equal(api.render([cage])[0].agent,'omen');
  assert.equal(api.render([cage])[0].life,6.4);
  assert.equal(cage.agent,'cypher');
  assert.equal(api.render([node])[0],node);
});
