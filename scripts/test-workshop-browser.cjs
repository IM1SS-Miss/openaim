'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { results, stats } = require('../app/workshop-browser');
const rows = [
  { state: 'local', versions: [{ code: '1111', name: '本机练习', category: 'ball', source: 'builtin' }] },
  ...[
    ['a', 4.9, 10, 231, 470, 'map'], ['b', 4.9, 18, 5, 300, 'ball'],
    ['c', 4.1, 1000, 600, 650, 'ball'], ['d', null, 0, 0, 888, 'map'],
  ].map(([code, rating, ratingCount, playersWeek, plays, category]) => ({ state: 'online', versions: [],
    publicItem: { code: code.repeat(16), title: '练习' + code, authorName: '测试', mapId: category === 'map' ? 'triad' : '',
      rating, ratingCount, playersWeek, plays, category } })),
];
test('rating ties use number of reviews, unique weekly players and total runs sort separately across all results', () => {
  const order = filters => results(rows, filters).map(c => c.match.code[0]).join('');
  assert.equal(order({ sort: 'rating' }).slice(0,3), 'bac');
  assert.equal(order({ sort: 'playersWeek' }), 'cabd1');
  assert.equal(order({ sort: 'plays' }), 'dcab1');
  assert.equal(order({ category: 'ball', origin: 'public', sort: 'rating' }), 'bc');
  assert.equal(order({ query: 'NO.CCCCCC' }), 'c');
  assert.equal(order({ query: '隐世修所', sort: 'plays' }), 'da');
  assert.equal(order({ mode: 'local', category: 'ball' }), '1');
  assert.equal(order({ map: 'triad', origin: 'builtin' }), '');
  assert.deepEqual(stats(rows[4].publicItem), { rating: '—', votes: '0', people: '0', plays: '888' });
  assert.equal(stats(rows[0].publicItem).people, '—');
  assert.ok(!rows.some(row => 'match' in row));
});