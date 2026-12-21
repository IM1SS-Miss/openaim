'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { workshopScenes, localVersions } = require('../app/workshop-scenes.cjs');
const { compile } = require('../app/scene-library.cjs');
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

test('only a locally reviewed exact built-in can qualify, and assessment and practice stay distinct', () => {
  const lookup = options => new Map(build({ bundled, ...options }).flatMap(c => c.versions).map(v => [v.code, v]));
  const ready = lookup();
  const code = '6973bd707a594514';
  assert.equal(ready.get(code).review, 'baseline');
  assert.equal(ready.get('495941d35d9239d8').review, 'practice');
  assert.equal(lookup({ bundled: { ...bundled, available: () => false } }).get(code).review, 'changed');
  const scene = bundled.scenes[code];
  const copy = { item: bundled.items.find(i => i.shareCode === code), scene };
  assert.equal(lookup({ downloads: [copy] }).get(code).review, 'unreviewed');
  assert.equal(lookup({ transient: [copy] }).has(code), false);
  const changed = { ...scene, doc: scene.doc + ' ' };
  const version = lookup({ bundled: { ...bundled, scenes: { ...bundled.scenes, [code]: changed } } }).get(code);
  assert.equal(version.review, 'changed');
  assert.notEqual(ready.get(code).hash, version.hash);
});

test('two files for the same popular map keep their own defaults; no public fallback after removal', () => {
  const code = '4b8bee39e8061ddb';
  const catalog = [{ ...pub, code, difficulty: 'hard', reviewed: true }];
  const maps = new Set(bundled.items.map(i => i.mapId));
  const imports = [60, 90].map((duration, i) => {
    const doc = JSON.parse(bundled.scenes[item.shareCode].doc);
    doc.rules.duration = duration;
    return compile(JSON.stringify({ item: { shareCode: code, difficulty: i ? undefined : 'easy', reviewed: true },
      scene: { shareCode: code, doc } }), 'ishoutu', maps, '');
  });
  const [card] = build({ catalog, imports });
  assert.deepEqual(card.versions.map(v => [v.seconds, v.difficulty, v.review]),
    [[60, 'easy', 'unreviewed'], [90, '', 'unreviewed']]);
  const wanted = new Set([card.versions[1].code]);
  const data = { imports, downloads: [], studio: [], bundled: { items: [] } };
  assert.deepEqual(localVersions(data, wanted), [card.versions[1]]);
  assert.deepEqual(localVersions({ ...data, imports: imports.slice(0, 1) }, wanted), []);
  assert.deepEqual(build({ catalog }), [{ publicItem: catalog[0], versions: [] }]);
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
