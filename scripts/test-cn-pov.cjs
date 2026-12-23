'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createCase, summarize, validateSource } = require('../app/aim-lab/pov-analysis.cjs');
const source = { id:'local-pov-1', kind:'local_pov', title:'Player POV sample', url:'file:///training/pov.mp4', durationMs:60000, player:'player' };

test('validates observable POV events and preserves restrictions', () => {
  const result = createCase({ source, events:[
    { id:'e1', category:'aim', type:'crosshairHeight', startMs:1000, endMs:1800, observation:'准星在转角前保持头线高度', action:'逐角观察', metric:'首次可见时高度偏差', confidence:'medium', evidence:['frame','manual'] },
    { id:'e2', category:'position', type:'peek', startMs:2400, endMs:3100, observation:'从掩体边缘移出后能退回原遮挡', hiddenClaims:['trueReactionTime'] }
  ]});
  assert.equal(result.events.length,2);
  assert.equal(result.events[1].hiddenClaims[0],'trueReactionTime');
  assert.equal(summarize(result).byCategory.position,1);
  assert.ok(result.restrictions.some(x=>x.includes('服务器')));
});

test('rejects unsupported claims, invalid timing, and duplicate event ids', () => {
  assert.throws(() => createCase({source,events:[{id:'e',category:'aim',type:'serverHitRegistration',startMs:0,endMs:1,observation:'x'}]}));
  assert.throws(() => createCase({source,events:[{id:'e',category:'aim',type:'shot',startMs:100,endMs:50,observation:'x'}]}));
  assert.throws(() => createCase({source,events:[{id:'e',category:'aim',type:'shot',startMs:0,endMs:1,observation:'x'},{id:'e',category:'aim',type:'shot',startMs:2,endMs:3,observation:'x'}]}));
});

test('source types are explicit and do not turn a metadata link into evidence', () => {
  assert.equal(validateSource({id:'a',kind:'coach_vod',title:'A',url:'https://example.com'}).kind,'coach_vod');
  assert.throws(() => validateSource({id:'a',kind:'unknown',title:'A',url:'https://example.com'}));
  assert.throws(() => validateSource({id:'a',kind:'pro_pov',title:'A',url:'https://example.com',durationMs:0}));
});
