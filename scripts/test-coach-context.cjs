'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { player, set } = require('./personal-coach-fixture.cjs');
const { buildCoachContext } = require('../app/coach-dialog-integration.js');

test('AI receives actual weekly time, weighted observed hits, plans, every ability and existing local projects', () => {
  const now = new Date('2026-12-22T12:00:00');
  const p = player();
  p.act('start');
  const view = p.complete(i => ({ shots: i < 4 ? 100 : 10, hits: i < 4 ? 50 : 10 }));
  const data = p.saved();
  data.assessments[0].startedAt = now.getTime() - 7200000;
  data.rounds.forEach(r => r.createdAt = now.getTime() - 3600000);
  const raw = data.rounds.map(r => ({ id: r.id.replace(/^coach-run:/, ''), shareCode: r.shareCode,
    hits: r.hits, shots: r.shots, seconds: 17, createdAt: r.createdAt, end: r.end }));
  const result = buildCoachContext({ data, view, runs: raw, hours: { days: { '2026-12-22': 765 } },
    lists: [{ name: '每日预瞄', items: [{ code: set.items[0].shareCode, rounds: 3 }] }], now,
    projects: set.items.map(i => ({ code: i.shareCode, title: i.name, category: 'map', source: 'builtin', playable: true })) });
  assert.equal(result.week.seconds, 765);
  assert.equal(result.week.rounds, 8, 'native/web duplicate records must not count twice');
  assert.equal(result.week.accuracy, 240 / 440 * 100, 'shots weight the result');
  assert.equal(result.week.streak, 1);
  assert.equal(result.abilities.length, 5);
  assert.equal(result.abilities.find(i => i.id === 'tracking').status, 'unmeasured');
  assert.equal(result.recent.length, 8);
  assert.equal(result.playlists[0].items[0].name, set.items[0].name);
  assert.equal(result.projects[0].playable, true);
  assert.equal(result.projectCoverage.total, set.items.length);
  assert.ok(JSON.stringify(result).includes('同一条件'));
  assert.ok(!Object.hasOwn(result, 'apiKey'));
});
test('project analysis includes older matching history, and keeps a separate online project with the same code unplayed', () => {
  const code = '1111111111111111', other = '2222222222222222';
  const now = new Date(2026,11,22,9), runs = Array.from({length: 25}, (_,n) => ({
    id:'run-' + n, shareCode:n===0 ? code : other, createdAt:now.getTime()-90000+n, hits:3, shots:5, seconds:20,
  }));
  const projects = [{ code, source:'builtin', title:'Local', playable:true }, {code, source:'ishoutu', title:'Public', rating:4.7, playersWeek:500}];
  const local = buildCoachContext({ runs, projects, focus:projects[0], now });
  assert.equal(local.recent.length,20);
  assert.equal(local.selectedProject.recent.length,1);
  assert.equal(local.selectedProject.recent[0].accuracy,60);
  const foreign = buildCoachContext({ runs, projects, focus:projects[1], now });
  assert.equal(foreign.selectedProject.recordedRounds,0);
  assert.equal(foreign.selectedProject.playersWeek,500);
  assert.equal(foreign.projects[0].source,'ishoutu');
});
test('missing hits do not fabricate accuracy, and skipped or interrupted plans are excluded', () => {
  const now = new Date(2026,11,22,12), at=now.getTime()-100;
  const code = '1111111111111111';
  const data = {plans:[{id:'p',rounds:1}, {id:'q',rounds:1}, {id:'z',rounds:2}],completions:[
    {planId:'p',state:'skipped',at}, {planId:'q',state:'completed',at}, {planId:'z',state:'interrupted',at},
  ]};
  const runs = [{shareCode:code,id:'legacy',createdAt:at,accuracy:79,shots:33,seconds:26},
    {shareCode:code, id:'deleted', createdAt:at,deletedAt:at,accuracy:99,hits:99,shots:100},
    {shareCode:code, id:'future', createdAt:at+500,hits:20,shots:20}];
  const answer = buildCoachContext({data, runs, now});
  assert.equal(answer.week.plansCompleted,1);
  assert.equal(answer.week.rounds,1);
  assert.equal(answer.week.accuracy,null);
  assert.equal(answer.week.seconds,26);
  assert.equal(answer.recent[0].accuracy,79);
  assert.equal(buildCoachContext({now}).week.streak,0);
});