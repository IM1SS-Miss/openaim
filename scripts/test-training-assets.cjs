const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { inventory, collision, verify } = require('./training-assets.cjs');

test('four maps have collision and four viewmodels resolve across site and base', () => {
  const data = inventory();
  assert.deepEqual(Object.keys(data.maps), ['Haven', 'Sunset', 'Split', 'Ascent']);
  assert.equal(Object.keys(data.weapons).length, 4);
  for (const w of Object.values(data.weapons)) {
    assert.ok(w.main.animations.armsFire.frames > 0 && w.equip.animations.gun.seconds > 0);
  }
  assert.equal(data.supplement, undefined);
});

test('bad triangle indices, transforms, channel counts and map identities fail closed', () => {
  const source = require('../app/site/aim-maps/triad.collision.json');
  for (const change of [d => d.prims[0].idx[0] = -1, d => d.sets.pawn.m.pop(),
    d => d.sets.projectile.tris++, d => d.map = 'ascent']) {
    const d = structuredClone(source);
    change(d);
    assert.throws(() => collision(d, 'triad'));
  }
});

test('supplement verification rejects drift, omissions, duplicates and unsafe paths', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'training-pack-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const body = '{}';
  const row = { path: 'a.json', bytes: 2, sha256: createHash('sha256').update(body).digest('hex') };
  const run = (...files) => {
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ schema_version: '1.0',
      summary: { file_count: files.length, total_bytes: files.length * 2 }, files }));
    return verify(dir, ['a.json']);
  };
  fs.writeFileSync(path.join(dir, 'a.json'), body);
  assert.deepEqual(run(row).docs.get('a.json'), {});
  assert.throws(() => run(row, row), /重复/);
  for (const name of ['../a.json', 'a\\b', '/absolute', 'C:foo']) {
    assert.throws(() => run({ ...row, path: name }), /非法/);
  }
  assert.throws(() => run({ ...row, bytes: 3 }), /大小/);
  fs.writeFileSync(path.join(dir, 'b.json'), body);
  assert.throws(() => run({ ...row, path: 'b.json' }), /未登记/);
  fs.writeFileSync(path.join(dir, 'a.json'), '[]');
  assert.throws(() => run(row), /SHA-256/);
});
