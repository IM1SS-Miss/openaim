'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRound } = require('../app/aim-lab/round.mjs');
const { createAdvisor } = require('../app/aim-lab/advice.cjs');
const { create } = require('../app/aim-lab/profile-store.cjs');
const { summarize } = require('../app/round-evidence.js');
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'openvaim-profile-'));
  const file = path.join(root,'training.sqlite');
  let db = create(file);
  t.after(() => {
    db.close();
    assert.equal(path.dirname(root),path.resolve(os.tmpdir()));
    fs.rmSync(root, { recursive:true, force:true });
  });
  return { db, reopen() { db.close(); db = create(file); return db; } };
}
function sample(hits=10, mode='switch', retest=false) {
  const round = createRound(mode,retest,false);
  for (let i=0;i<16;i++) {
    const target = round.target();
    if (mode==='stop') {
      if (i!==1) round.key('KeyA',true);
      if (i!==0) round.key('KeyA',false);
    }
    round.click({ x:target.x + (i<hits ? 3 : 30), y:target.y+4 }, (i+1)*300);
  }
  return { ...round.stats(), width:700 };
}

test('persistent archive and advice compare six like rounds across process lifetimes', t => {
  const p = setup(t);
  for (let i=0;i<3;i++) p.db.record(sample(4));
  p.db.record(sample(1,'switch',true));
  p.db.record({ ...sample(2), width:690 });
  for (let i=0;i<3;i++) p.db.record(sample(12));
  const db = p.reopen();
  assert.equal(db.profile().total,8);
  const {analysis:a,trend} = db.detail(db.list()[0].id);
  assert.deepEqual(trend,{n:6,before:{rate:25,seconds:4.8},after:{rate:75,seconds:4.8}});
  assert.equal(a.medianError,5);
  assert.equal(a.p90,Math.hypot(30,4));
  assert.equal(a.typicalGap,300);
  assert.deepEqual(a.directions,{左:0,右:4,上:0,下:0});
  const advisor = createAdvisor(() => db.advice());
  const result = advisor.query('逐枪分析');
  assert.match(result.evidence,/25.0% → 75.0%/);
  assert.match(result.evidence,/右4/);
  assert.ok(!JSON.stringify(result).includes('"dx"'));
  db.remove(db.list()[0].id);
  assert.match(advisor.query('长期趋势').evidence,/5\/6/);
  db.clear();
  assert.equal(advisor.query('逐枪分析').plan,undefined);
});

test('malformed restore rolls back prior insertions and duplicate imports remain idempotent', t => {
  const {db} = setup(t);
  db.record(sample(16,'stop'));
  db.record(sample());
  const archive = db.backup();
  assert.equal(db.restore(archive),0);
  db.clear();
  const bad = JSON.parse(archive);
  bad.rows[0].shots[0].dx = 500;
  assert.throws(()=>db.restore(JSON.stringify(bad)));
  assert.equal(db.profile().total,0);
  assert.equal(db.restore(archive),2);
  const { row,analysis:a } = db.detail(db.list()[1].id);
  assert.deepEqual([row.early,row.missing,a.onTarget,a.misses],[1,1,16,0]);
  assert.throws(()=>db.record({...sample(),done:false}));
  assert.throws(()=>db.record({...sample(),hits:0}));
  assert.throws(()=>db.restore('{bad'));
});

test('tracking coverage stays separate and never generates per-shot evidence', t => {
  const {db} = setup(t);
  const r = createRound('track',false,false);
  r.frame(r.target(),0); r.frame(null,500); r.frame(null,15000);
  db.record({...r.stats(),width:700});
  const { row, analysis, trend } = db.detail(db.list()[0].id);
  assert.deepEqual([row.hits,row.samples,row.shots.length,analysis,trend.n],[1,2,0,null,0]);
  assert.equal(db.restore(db.backup()),0);
});

test('web and native evidence stays isolated, missing fields remain null, re-save deduplicates', t => {
  const {db} = setup(t);
  const record = {id:'run-1',shareCode:'1234567812345678',sceneHash:'1234567812345678'};
  const samples = [{tick:4,movement:0,firing:.2},{tick:20,movement:1,firing:0}];
  const native = {...summarize(record,{ native:true,hits:1,shots:2,nativeShots:{samples} }),eligible:true};
  assert.ok(db.archive(native));
  assert.equal(db.archive(native),false);
  const a = db.detail(db.list()[0].id).analysis;
  assert.equal(a.shots[0].hit,null);
  assert.equal(a.typicalGap,125);
  const web = { ...summarize(record,{hits:1,shots:2,coach:{tickSeconds:1/60,rows:[
    {tick:1,first:true,hit:true,speed:1.2},{tick:4,hit:false,speed:0} ]}}),eligible:true };
  assert.ok(db.archive(web));
  assert.equal(db.detail(db.list()[0].id).analysis.firstHits,1);
  assert.equal(db.advice().length,0);
  assert.throws(()=>db.archive({...web,aided:true}));
  assert.throws(()=>db.archive({...web,hits:2}));
  const backup=db.backup(); db.clear();
  assert.equal(db.restore(backup),2);
  assert.equal(db.restore(backup),0);
});
