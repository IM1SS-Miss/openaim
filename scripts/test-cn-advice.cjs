'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdvisor } = require('../app/aim-lab/advice.cjs');
const { player } = require('./personal-coach-fixture.cjs');
const sample = { mode:'switch', done:true, retest:false, easy:false, width:760, hits:6, samples:16, early:0, missing:0, elapsed:6800 };

test('uses original verified coach rules, respects removal and does not infer positioning', () => {
  const p = player(), advisor = createAdvisor();
  p.act('start');
  const view = p.complete(i => ({ shots:20, hits:i < 4 ? 7 : 19 }));
  advisor.assess(view);
  const rec = advisor.query('今天练什么');
  assert.equal(rec.plan.mode, 'switch');
  assert.match(rec.evidence, /7\/20/);
  assert.equal(rec.confidence, '中');
  assert.equal(advisor.query('清角').plan, undefined);
  assert.equal(advisor.query('架枪').plan, null);
  assert.equal(advisor.query('定位', '', false).plan, undefined);
  assert.equal(advisor.query('我的跟枪').plan, undefined);
  assert.equal(advisor.query('今天练什么最新版本急停多少毫秒').plan, undefined);
  advisor.assess(null,true);
  assert.equal(advisor.query('定位').plan, undefined);
});

test('group only comparable rounds, distinguish repeated observations and drop interrupted data', () => {
  const a = createAdvisor();
  assert.throws(() => a.record({ ...sample, done:false }));
  assert.throws(() => a.record({ ...sample, hits:17 }));
  for (const change of [{ width:700 },{ easy:true },{ retest:true },{}]) a.record({ ...sample,...change });
  assert.equal(a.query('转火').confidence, '初步观察');
  a.record(sample);
  a.record({ ...sample, hits:16 });
  assert.equal(a.query('转火').confidence, '低');
  a.record({ ...sample, mode:'precision', hits:16 });
  assert.equal(a.query('个性化训练').plan.mode, 'switch');
  assert.equal(a.query('上一轮').plan.mode, 'precision');
  assert.equal(a.query('今天练什么').plan.rounds, 2);
  a.clear();
  assert.equal(a.query('今天练什么').plan, undefined);
});

test('video examples never supply evidence of a personal mistake or prescribe extra rounds', () => {
  const advisor = createAdvisor();
  for (let i=0;i<3;i++) advisor.record(sample);
  const example = advisor.query('退镜转火');
  assert.ok(example.matches[0].clip);
  assert.ok(!example.plan);
  assert.equal(advisor.query('同屏双人').confidence,undefined);
  assert.equal(advisor.query('转火').plan.rounds,2);
});

test('order errors are distinct from missed shots, sparse tracking never triggers a finding', () => {
  const a = createAdvisor();
  for (let i=0;i<3;i++) {
    a.record({ ...sample, mode:'stop', missing:3 });
    a.record({ ...sample, mode:'track', elapsed:15000, samples:60 });
  }
  assert.match(a.query('停步单点').evidence, /漏按 9 次/);
  assert.equal(a.query('跟枪').confidence,'初步观察');
  assert.equal(a.query('个性化训练').plan.mode,'stop');
  assert.equal(a.query('我的枪法有什么薄弱项').plan.mode,'stop');
  assert.equal(a.query('我的命中率').plan.mode,'stop');
});
