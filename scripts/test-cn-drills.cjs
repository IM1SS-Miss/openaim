'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRound, count, duration, modes } = require('../app/aim-lab/round.mjs');

test('first clicks, misses, completion, fixed denominator and alternate forms', () => {
  for (const id of Object.keys(modes)) {
    const r = createRound(id, false, false);
    assert.notDeepEqual(r.target(), createRound(id, true, false).target());
    assert.equal(r.stats().rate, null);
    if (id === 'track' || id === 'stop') continue;
    for (let i = 0; i < count; i++) r.click(i % 2 ? r.target() : { x: 0, y: 0 }, 500 * i);
    assert.ok(r.stats().done);
    r.click(r.target(), 20000);
    assert.equal(r.stats().rate, 0.5);
    assert.equal(r.stats().elapsed, 7500);
  }
});

test('movement requires a new keypress and release of both keys for each shot', () => {
  const r = createRound('stop', false, false);
  r.key('KeyA', true);
  r.key('KeyD', true);
  r.key('KeyA', false);
  r.click(r.target(), 20);
  r.key('KeyD', false);
  r.click(r.target(), 30);
  r.key('KeyA', true);
  r.key('KeyA', false);
  r.click(r.target(), 40);
  const { early, missing, hits, samples } = r.stats();
  assert.deepEqual([early, missing, hits, samples], [1, 1, 1, 3]);
});

test('tracking measures frame coverage, never clicks or post-deadline frames', () => {
  const r = createRound('track', true, false);
  r.click(r.target(), 42);
  r.frame(r.target(), 0);
  r.frame(null, 500);
  r.frame(null, duration);
  assert.equal(r.stats().rate, 0.5);
  assert.ok(r.stats().done);
});
