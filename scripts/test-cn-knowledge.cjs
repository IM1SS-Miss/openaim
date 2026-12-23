'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ask, verified } = require('../app/cn-knowledge.cjs');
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
  assert.ok(cases.typical.length >= 62 && missed.length <= 3, missed.join(', '));
  assert.deepEqual(new Set(cases.typical.map(c => c[1])), new Set(book.cards.map(c => c.knowledgeId)));
  assert.ok(cases.unsupported.length >= 10);
  for (const [text, filters] of cases.unsupported) assert.deepEqual(ask(text, filters).matches, [], text);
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
