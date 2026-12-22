'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCatalog } = require('../app/scene-catalog.cjs');

const item = (id, version = 1) => ({ code: String(id).padStart(16, '0'), title: '微调 ' + id,
  category: 'ball', authorName: '作者', version, authorCode: 'ignore', description: 'not cached' });
const page = (list, total = list.length) => Response.json({ code: '00000', data: { list, total } });
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openvaim-catalog-'));
  t.after(() => {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  return { dir, store: request => createCatalog(dir, request) };
}

test('explicit anonymous pagination follows the server cap, deduplicates overlaps and keeps only display fields', async t => {
  const { store } = fixture(t);
  let calls = 0;
  const catalog = store(async (url, options) => {
    const u = new URL(url);
    assert.equal(u.origin, 'https://ishoutu.cn');
    assert.equal(u.pathname, '/prod-api/api/v1/public/val/aimlab/pw/items');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, undefined);
    assert.equal(u.searchParams.get('pageNum'), String(++calls));
    return page(calls === 1 ? [item(1), item(2)] : [item(2, 2), item(3)], 3);
  });
  assert.equal(catalog.read().items.length, 0);
  assert.equal(calls, 0);
  const first = catalog.refresh();
  assert.throws(() => catalog.clear(), /同步中/);
  const [a,b] = await Promise.all([first, catalog.refresh()]);
  assert.equal(a,b);
  assert.equal(calls, 2);
  assert.deepEqual(a.items.map(i => i.version), [1,2,1]);
  assert.ok(!JSON.stringify(a).includes('not cached') && !JSON.stringify(a).includes('authorCode'));
  assert.deepEqual(store().read(), a);
});

test('compare only against the last complete snapshot and remove delisted entries', async t => {
  const { store } = fixture(t);
  const first = await store(() => page([item(1),item(2),item(3),item(4)])).refresh();
  assert.ok(first.items.every(i => !i.change));
  const next = await store(() => page([item(2,2), { ...item(3), updatedTime: '2026-11-05' }, item(4), item(5)])).refresh();
  assert.deepEqual(next.items.map(i => i.change), ['updated','updated','','new']);
  assert.deepEqual(store().read(), next);
});

test('offline, partial pages, repeated pages, changed totals, invalid items and rollbacks keep the last good snapshot', async t => {
  const { store } = fixture(t);
  const good = await store(() => page([item(1,2)])).refresh();
  for (const failure of [() => { throw Error('offline'); }, () => new Response('denied',{status:403}),
    () => new Response('<html>'), () => page([]), () => page([item(1)]), () => page([item(1,2)], 2),
    () => page([{...item(2), code: 'broken'}]), () => page([item(2)], 5001),
    url => url.includes('pageNum=1&') ? page([item(2)],2) : page([item(3)],3),
    url => url.includes('pageNum=1&') ? page([item(2)],2) : new Response('unavailable', {status:503})]) {
    await assert.rejects(store(failure).refresh());
    assert.deepEqual(store().read(), good);
  }
});

test('clear affects only the public cache; incompatible or corrupt files require explicit clearing', async t => {
  const { dir, store } = fixture(t);
  const file = path.join(dir, 'ishoutu-catalog.json');
  const other = path.join(dir, 'local.json');
  fs.writeFileSync(other, 'keep');
  for (const raw of ['{', '{"format":2}', '{"format":1,"source":"other","syncedAt":1,"items":[]}']) {
    fs.writeFileSync(file,raw);
    assert.ok(store().read().warning);
    await assert.rejects(store(() => page([item(2)])).refresh(), /缓存/);
    assert.equal(fs.readFileSync(file,'utf8'), raw);
    store().clear();
    assert.equal(store().read().syncedAt, 0);
    assert.equal(fs.readFileSync(other,'utf8'), 'keep');
  }
});

test('workshop sync preserves website ratings, weekly unique players, total plays and the basic target list independently', async t => {
  const { dir } = fixture(t);
  const stats = { rating: 4.7, ratingCount: 105, playersWeek: 364, plays: 5402, favorites: 68000 };
  const target = { type: 'ball', name: '网格射击', shareCode: '026d12c2f102811b', playCount: 3207283, rating: 4.9, ratingCount: 930 };
  const catalog = createCatalog(dir, (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return url.includes('/workshop?') ? Response.json({ code: '00000', data: [target, { type: 'hold' }] }) :
      page([{ ...item(1), ...stats, facts: { duration: 60, weapon: 'vandal', scoring: 'clicking' } }, { ...item(2), rating: null, plays: 0 }]);
  }, { targets: true });
  const result = await catalog.refresh();
  assert.equal(result.items[0].playersWeek, 364);
  assert.equal(result.items[0].rating, 4.7);
  assert.equal(result.items[0].plays, 5402);
  assert.equal(result.items[0].facts.duration, 60);
  assert.equal(result.items[1].rating, null);
  assert.equal(result.items[1].plays, 0);
  assert.equal(result.targets.length, 1);
  assert.equal(result.targets[0].plays, 3207283);
  assert.equal(result.targets[0].playersWeek, null);
  assert.deepEqual(result, catalog.read());
  const partial = createCatalog(dir, url => url.includes('/workshop?') ? new Response('offline', { status: 503 }) :
    page([{ ...item(1), ...stats, plays: 6400 }]), { targets: true });
  const changed = await partial.refresh();
  assert.equal(changed.items[0].plays, 6400);
  assert.equal(changed.targets[0].plays, 3207283);
  assert.match(changed.targetWarning, /小球/);
  assert.equal(changed.targetSyncedAt, result.targetSyncedAt);
  assert.equal(partial.clear().targets.length, 0);
});