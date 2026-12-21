'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { workshopScenes } = require('../app/workshop-scenes.cjs');
const bundled = require('../app/training-set.json');
const item = bundled.items[0];
const pub = { title: item.name, code: item.shareCode, version: 4, difficulty: 'hard' };
const build = options => workshopScenes({ studio: [], downloads: [], imports: [], catalog: [pub], bundled: { items: [] }, ...options });
function imported(code, source = 'ishoutu', duration = 60) {
  const scene = bundled.scenes[item.shareCode];
  const doc = JSON.parse(scene.doc);
  doc.rules.duration = duration;
  return { item: { ...item, shareCode: code }, scene: { ...scene, shareCode: code, doc: JSON.stringify(doc) },
    summary: { source, origin: pub.code, version: 'local-' + code } };
}

test('public codes and titles never substitute for a local version across sources', () => {
  const cards = build({ bundled, imports: [imported('aaaaaaaaaaaaaaaa', 'file')] });
  assert.equal(cards.length, bundled.items.length + 2);
  assert.deepEqual(cards.find(c => c.publicItem).versions, []);
  assert.equal(cards.filter(c => c.versions[0]?.source === 'builtin').length, bundled.items.length);
});

test('matched imports retain independent launch codes, hashes and file conditions without inheriting online difficulty', () => {
  const imports = [imported('aaaaaaaaaaaaaaaa'), imported('bbbbbbbbbbbbbbbb', 'ishoutu', 90)];
  const cards = build({ imports });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].publicItem.version, 4);
  assert.deepEqual(cards[0].versions.map(i => [i.code, i.seconds, i.difficulty, i.hash]),
    imports.map((i, n) => [i.item.shareCode, n ? 90 : 60, '', i.summary.version]));
  assert.equal(build({ imports, catalog: [] }).length, 2);
});

test('skip unreadable and mismatched versions, preserve absent metadata, and honor lobby priority for a code', () => {
  const entry = imported('cccccccccccccccc');
  entry.scene.doc = JSON.stringify({ schemaVersion: 2, environment: {}, rules: { playerMovable: false } });
  const damaged = imported('dddddddddddddddd');
  damaged.scene.doc = '{';
  const mismatch = imported('eeeeeeeeeeeeeeee');
  mismatch.scene.shareCode = pub.code;
  const cards = build({ studio: [entry], downloads: [entry], imports: [damaged, mismatch] });
  assert.equal(cards.length, 2);
  assert.equal(cards[0].versions[0].source, 'studio');
  assert.equal(cards[0].versions[0].seconds, null);
  assert.equal(cards[0].versions[0].movable, false);
  assert.equal(cards[0].versions[0].weapon, '');
  assert.deepEqual(cards[1].versions, []);
});
