const test = require('node:test');
const assert = require('node:assert/strict');
const { inspect, routes } = require('./training-routes.cjs');

const origin = { x: 0, y: 0, z: 0 };
const map = { id: 'fixture', standAt: () => [0], topsAt: () => [], wall: () => false };
const doc = {
  environment: { map: map.id }, playerSpawn: { position: origin }, blocks: [],
  spawners: [{ id: 'target', kind: 'fixed', position: { ...origin, x: 1 } }],
  actors: [{ id: 'bot', behaviors: [{ kind: 'cross', waypoints: [origin, { ...origin, x: 2 }] }] }],
};

test('four maps cover two benchmarks, two practices and one unreviewed candidate', async () => {
  const results = await routes();
  assert.deepEqual(results.flatMap(r => r.errors), []);
  assert.deepEqual(results.map(r => [r.map, r.reviewed, r.points, r.segments]).sort(), [
    ['ascent', false, 15, 0], ['bonsai', true, 16, 0], ['juliett', true, 28, 18],
    ['juliett', true, 31, 20], ['triad', true, 18, 0],
  ]);
  assert.deepEqual(results.flatMap(r => r.review.map(x => r.map + '/' + x.label)).sort(),
    ['ascent/spawner-5', 'juliett/actor-3-spot8/0', 'juliett/actor-3-spot8/2']);
});

test('an exact surface with uncertain clearance requires review, a void fails', () => {
  const hole = { ...map, standAt: x => x === 1 ? [] : [0] };
  const out = inspect(doc, hole, () => null);
  assert.equal(out.errors[0].reason, 'unsupported');
  const ledge = inspect(doc, { ...hole, topsAt: () => [0] }, () => null);
  assert.equal(ledge.errors.length, 0);
  assert.equal(ledge.review[0].label, 'target');
  assert.throws(() => inspect(doc, { ...map, id: 'other' }, () => null), /不匹配/);
});

test('enclosed start, blocked bot segment and wall inside long segment are distinguished', async () => {
  const { pathBlocked } = await import('../app/studio/drill.js');
  const wall = { shape: 'box', position: { ...origin, x: 1 }, size: { x: 0.1, y: 2, z: 1 }, collidable: true };
  const out = inspect({ ...doc, blocks: [wall] }, map, pathBlocked);
  assert.equal(out.errors[0].reason, 'path-blocked');
  const enclosed = inspect(doc, { ...map, wall: () => true }, pathBlocked);
  assert.deepEqual(enclosed.errors.map(x => x.reason), ['no-exit', 'wall']);
  const mid = inspect(doc, { ...map, wall: (x, y, z, bx) => x < 1 && bx >= 1 && bx - x <= 0.25 }, pathBlocked);
  assert.deepEqual(mid.errors.map(x => x.reason), ['wall']);
});
