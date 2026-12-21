'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createLibrary, compile, LIMIT } = require('../app/scene-library.cjs');
const { items, scenes } = require('../app/training-set.json');
const maps = new Set(items.map(i => i.mapId).filter(Boolean));
const sample = scenes[items[0].shareCode];
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openvaim-scenes-'));
  t.after(() => {
    for (const file of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, file));
    fs.rmdirSync(dir);
  });
  const load = () => createLibrary(dir, maps, code => !!scenes[code]);
  return { dir, load, lib: load() };
}

test('bundled v2 packages including dispatcher drills keep game data but cannot claim stock identity', () => {
  const seen = new Set();
  for (const item of items) {
    const scene = scenes[item.shareCode];
    const entry = compile(JSON.stringify({ item: { ...item, ranked: true }, scene }), 'file', maps, '');
    const code = entry.item.shareCode;
    assert.match(code, /^[a-f0-9]{16}$/);
    assert.ok(!seen.has(code) && !scenes[code]);
    seen.add(code);
    assert.equal(entry.summary.origin, item.shareCode);
    assert.equal(entry.summary.author, scene.authorNickname || '未知作者');
    assert.equal(entry.item.ranked, undefined);
    const doc = JSON.parse(scene.doc);
    doc.meta.id = entry.item.sceneKey;
    assert.deepEqual(JSON.parse(entry.scene.doc), doc);
  }
});

test('raw editor JSON round-trips exactly; reorder is duplicate, source and revision are independent', t => {
  const { lib, load } = fixture(t);
  const raw = '\uFEFF' + sample.doc;
  const a = lib.add(raw, 'ishoutu');
  const doc = JSON.parse(sample.doc);
  const reordered = JSON.stringify(Object.fromEntries(Object.entries(doc).reverse()), null, 2);
  assert.deepEqual(lib.add(reordered, 'ishoutu'), { code: a.code, duplicate: true });
  const b = lib.add(sample.doc, 'file');
  doc.rules.duration += 1;
  const c = lib.add(JSON.stringify(doc), 'ishoutu');
  const reload = load();
  assert.equal(reload.list().items.length, 3);
  assert.equal(reload.exportRaw(a.code), raw);
  reload.remove(a.code);
  assert.throws(() => reload.exportRaw(a.code));
  assert.throws(() => reload.remove('../outside'));
  assert.deepEqual(load().list().items.map(x => x.code).sort(), [b.code, c.code].sort());
});

test('invalid, oversize, incompatible and empty drafts do not write to disk', t => {
  const { dir, lib } = fixture(t);
  for (const raw of ['{', 'null', ' '.repeat(LIMIT + 1), '{"__proto__":{}}']) assert.throws(() => lib.add(raw, 'file'));
  for (const change of [d => d.schemaVersion++, d => d.environment.map = 'not-installed', d => d.playerSpawn.position.x = null,
    d => d.spawners[0].actorTemplateId = 'missing', d => d.actors = [], d => d.rules.studioRecord = true,
    d => d.rules.duration = 0, d => d.spawners[0].maxAlive = 999999]) {
    const doc = JSON.parse(sample.doc);
    change(doc);
    assert.throws(() => lib.add(JSON.stringify(doc), 'file'));
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('local ID conflicts, modified files, unknown storage versions and broken files stay isolated', t => {
  const { dir, lib, load } = fixture(t);
  assert.throws(() => createLibrary(dir, maps, () => true).add(sample.doc, 'file'), /编号/);
  const { code } = lib.add(sample.doc, 'file');
  lib.add(sample.doc, 'ishoutu');
  const file = path.join(dir, code + '.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.raw = JSON.stringify({ ...JSON.parse(data.raw), meta: { name: 'modified' } });
  fs.writeFileSync(file, JSON.stringify(data));
  fs.writeFileSync(path.join(dir, '0123456789abcdef.json'), '{');
  fs.writeFileSync(path.join(dir, 'fedcba9876543210.json'), '{"format":2}');
  assert.equal(load().list().skipped, 3);
  assert.equal(load().all().length, 1);
  assert.throws(() => load().add(sample.doc, 'file'), /编号/);
});
