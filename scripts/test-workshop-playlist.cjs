'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../app/playlist.js'), 'utf8');
const key = 'es-playlists-v1';
const defaultCode = 'aaaaaaaaaaaaaaaa';
const chosen = { code: 'bbbbbbbbbbbbbbbb', source: 'import', hash: '1'.repeat(64), name: '90 秒版本' };
const legacy = { id: 'old', name: '旧清单', items: [{ code: defaultCode, rounds: 2 }] };

function storage() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
}

// Run the actual renderer with a grouped lobby whose default is NOT the selected version.
function lobby(localStorage = storage(), sessionStorage = storage()) {
  const started = [];
  const window = {
    __aimLobby: {
      drills: () => [{ code: defaultCode, codes: [defaultCode, chosen.code], name: '60 秒版本' }],
      start(code) { started.push(code); return true; },
      ready: () => true, repaint() {}, showPlaylists() {},
    },
    __aimDesktop: { sceneLibrary: async () => [chosen] },
  };
  let poll;
  vm.runInNewContext(source, {
    window, localStorage, sessionStorage, setInterval(fn) { poll = fn; }, clearInterval() {},
    requestAnimationFrame() {}, addEventListener() {}, document: { addEventListener() {}, removeEventListener() {},
      querySelector: () => null, body: { classList: { contains: () => false } } },
  });
  return { window, pl: window.__aimPlaylist, started, localStorage, sessionStorage,
    async advance() { poll(); await new Promise(resolve => setImmediate(resolve)); } };
}

test('offline restart launches the chosen variant, scopes results to its exact code, and leaves coach data intact', async () => {
  const first = lobby();
  first.localStorage.setItem('personal-coach-v1', 'untouched');
  const { id } = await first.pl.addVersion(chosen, '');
  const next = lobby(first.localStorage);
  assert.equal(next.pl.lists()[0].id, id);
  await next.pl.start(id);
  await next.advance();
  await next.advance();
  assert.deepEqual(next.started, [chosen.code]);
  assert.deepEqual([...next.pl.live.queue[0].codes], [chosen.code]);
  assert.equal(next.pl.live.queue[0].name, chosen.name);
  assert.equal(next.localStorage.getItem('personal-coach-v1'), 'untouched');
  assert.equal(next.window.__aimCoachRun, undefined);
});

test('legacy list still works; a missing, replaced or unreadable pinned row blocks a mixed queue before the first launch', async () => {
  const l = lobby();
  l.localStorage.setItem(key, JSON.stringify([legacy]));
  await l.pl.start('old');
  await l.advance();
  assert.deepEqual(l.started, [defaultCode]);
  l.pl.stop();
  await l.pl.addVersion(chosen, 'old');
  assert.deepEqual(JSON.parse(l.localStorage.getItem(key))[0].items[0], legacy.items[0]);
  for (const current of [[], [{ ...chosen, hash: '2'.repeat(64) }], [{ ...chosen, source: 'download' }],
    [{ ...chosen, code: defaultCode }], null]) {
    l.window.__aimDesktop.sceneLibrary = async () => current;
    await l.pl.start('old');
    assert.equal(l.pl.live, null);
    await assert.rejects(l.pl.addVersion(chosen, 'old'), /重新/);
  }
  assert.deepEqual(l.started, [defaultCode]);
  assert.equal(JSON.parse(l.localStorage.getItem(key))[0].items.length, 2);
});

test('a session restored between rounds rechecks the document before launching', async () => {
  const l = lobby();
  const { id } = await l.pl.addVersion(chosen, '');
  await l.pl.start(id);
  const restored = lobby(l.localStorage, l.sessionStorage);
  restored.window.__aimDesktop.sceneLibrary = async () => [];
  await restored.advance();
  await restored.advance();
  assert.equal(restored.pl.live, null);
  assert.deepEqual(restored.started, []);
});
