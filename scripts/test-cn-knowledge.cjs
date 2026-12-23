'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ask, verified, clips, replay } = require('../app/cn-knowledge.cjs');
const book = require('../app/aim-lab/knowledge.json');
const cases = require('./cn-questions.json');

test('M6 independent examples and gaps', t => {
  const missed = [];
  for (const [text, expected] of cases.typical) {
    const { answer, matches } = ask(text);
    assert.ok(matches.length <= 3);
    if (!matches.some(m => m.knowledgeId === expected)) missed.push(text);
    if (matches.length) assert.ok(answer.includes('[' + matches[0].knowledgeId + ']'));
    if (matches.length) assert.ok(['低','中'].includes(matches[0].confidence.label));
  }
  t.diagnostic('Top 3: ' + (cases.typical.length - missed.length) + '/' + cases.typical.length);
  assert.ok(cases.typical.length >= 86 && missed.length <= 3, missed.join(', '));
  assert.deepEqual(new Set(cases.typical.map(c => c[1])), new Set(book.cards.map(c => c.knowledgeId)));
  assert.ok(cases.unsupported.length >= 10);
  for (const [text, filters] of cases.unsupported) assert.deepEqual(ask(text, filters).matches, [], text);
});

test('reviewed videos have playable ranges, independent observations and safe links', () => {
  const menu = clips();
  assert.equal(menu.length,24);
  assert.equal(new Set(menu.map(item => item.video)).size,12);
  for (const item of menu) {
    const card = ask(item.title).matches[0];
    assert.equal(card.knowledgeId,item.knowledgeId);
    const { media, url } = card.citation;
    assert.equal(card.confidence.level,'low');
    assert.match(media.sha256,/^[a-f0-9]{64}$/);
    assert.ok(card.clip.startMs >= 0 && card.clip.startMs < card.clip.endMs && card.clip.endMs <= media.durationMs);
    assert.equal(url, media.url+'#t='+card.clip.startMs/1000+','+card.clip.endMs/1000);
    assert.equal(new URL(url).origin,'https://cmsassets.rgpub.io');
    assert.notEqual(card.clip.observation,card.correction);
  }
  assert.equal(replay('stop'),null);
  assert.equal(replay('https://example.org/'),null);
  const demo = structuredClone(book);
  const card = demo.cards.find(c => c.clip);
  const source = demo.sources[card.source];
  source.active = false;
  assert.ok(!verified(demo,card));
  source.active = true;
  card.clip.endMs++;
  assert.ok(!verified(demo,card));
  card.clip.endMs = source.media.durationMs + 1;
  assert.ok(!verified(demo,card));
});

test('source withdrawal, pending review, scope and evidence all gate retrieval before ranking', () => {
  const copy = structuredClone(book);
  const query = () => ask('急停', {}, copy).matches;
  const stop = copy.cards.find(c => c.knowledgeId === 'stop');
  assert.equal(query().length, 1);
  copy.sources[stop.source].active = false;
  assert.equal(query().length, 0);
  copy.sources[stop.source].active = true;
  stop.reviewStatus = 'pending';
  assert.equal(query().length, 0);
  stop.reviewStatus = 'source_checked';
  stop.evidence = 'video';
  assert.equal(query().length, 0);
  assert.equal(ask('急停', { evidence: 'video' }, copy).matches.length, 0, 'changed conditions need re-review');
  stop.evidence = 'general';
  assert.equal(query().length, 1);
  stop.correction = 'unreviewed replacement';
  assert.equal(query().length, 0);
  assert.equal(ask('急停', { category: 'position' }).matches.length, 0);
  for (const c of book.cards) {
    assert.ok(verified(book,c) && c.boundary && book.sources[c.source].section);
    assert.ok(book.sources[c.source].url.startsWith('https://'));
    if (c.category === 'position') assert.equal(c.recommendedDrill, null);
  }
});
