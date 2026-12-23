'use strict';
const { observation } = require('./advice.cjs');
const { modes, count } = require('./round.mjs');
const valid = n => Number.isFinite(n) && n >= 0;
function check(ok) { if (!ok) throw Error('逐枪样本与成绩不符，已拒绝写入。'); }
const median = a => {
  if (!a.length) return null;
  const v = [...a].sort((a,b) => a-b);
  return (v[Math.floor(v.length/2)] + v[Math.floor((v.length-1)/2)]) / 2;
};

function labRun(s) {
  const row = observation(s);
  check(row && Array.isArray(s.shots) && s.width <= 32768 && s.samples <= 1000000);
  const track = s.mode === 'track';
  check(s.shots.length === (track ? 0 : count));
  const radius = modes[s.mode].radius * (s.easy ? 1.4 : 1);
  const shots = s.shots.map(({ time, dx, dy, input, hit }, i) => {
    check(valid(time) && time <= s.elapsed && (!i || time >= s.shots[i-1].time));
    check(Number.isFinite(dx) && Number.isFinite(dy) && Math.abs(dx) <= 800 && Math.abs(dy) <= 440);
    check(input === 'ok' || (s.mode === 'stop' && ['early','missing'].includes(input)));
    check(hit === (input === 'ok' && Math.hypot(dx,dy) <= radius));
    return { time, dx, dy, input, hit };
  });
  if (!track) check(shots.at(-1).time === s.elapsed && shots.filter(r => r.hit).length === s.hits &&
    shots.filter(r => r.input === 'early').length === s.early && shots.filter(r => r.input === 'missing').length === s.missing);
  return { ...row, done:true, elapsed:s.elapsed, source:'lab', shots };
}

// Opt-in copy of a complete, eligible workshop round. Missing native shot outcomes stay null.
function workshopRun(data) {
  check(data?.valid === true && data.eligible === true && !data.aided && !data.noFire && !data.tracking &&
    data.weapon !== 'mixed' && typeof data.sceneHash === 'string' && /^[a-f0-9]{8,64}$/i.test(data.sceneHash) &&
    typeof data.shareCode === 'string' && /^[a-f0-9]{16}$/i.test(data.shareCode) && Number.isInteger(data.shots) && data.shots > 0 && data.shots <= 1024 &&
    Number.isInteger(data.hits) && data.hits >= 0 && data.hits <= data.shots && data.rows?.length === data.shots);
  const native = data.native === true, detailed = !native || data.detailed === true;
  const tickSeconds = native ? 1/128 : valid(data.tickSeconds) && data.tickSeconds > 0 ? data.tickSeconds : null;
  const shots = data.rows.map((s,i) => {
    check(!detailed || typeof s.hit === 'boolean');
    const tick = Number.isSafeInteger(s.tick) && s.tick >= 0 ? s.tick : null;
    const time = tick !== null && tickSeconds !== null ? Math.round(tick * tickSeconds * 1000) : null;
    check(time === null || valid(time));
    if (i && tick !== null && Number.isInteger(data.rows[i-1].tick)) check(tick >= data.rows[i-1].tick);
    return { time, hit:detailed ? s.hit : null, first:detailed && typeof s.first === 'boolean' ? s.first : null,
      speed:detailed && valid(s.speed) ? s.speed : null, spread:valid(s.spread) ? s.spread : null };
  });
  check(!detailed || shots.filter(s => s.hit).length === data.hits);
  return { source:native ? 'native' : 'web', mode:'workshop', hits:data.hits, samples:data.shots,
    shareCode:data.shareCode, sceneHash:data.sceneHash, shots };
}
function analyzeRun(row) {
  if (row.mode === 'track') return null;
  const shots = row.shots.map((s,i,a) => {
    const gap = i && s.time !== null && a[i-1].time !== null ? s.time - a[i-1].time : null;
    return { ...s, gap };
  });
  const typicalGap = median(shots.map(s => s.gap).filter(valid));
  if (row.source !== 'lab') {
    const first = shots.filter(s => s.first === true);
    const measured = shots.filter(s => s.speed !== null);
    return { shots, typicalGap, first:first.length, firstHits:first.filter(s => s.hit).length,
      measured:measured.length, moving:measured.filter(s => s.speed > 0).length };
  }
  const radius = modes[row.mode].radius * (row.easy ? 1.4 : 1);
  const distances = shots.map(s => Math.hypot(s.dx,s.dy)).sort((a,b) => a-b);
  const misses = shots.filter(s => s.input === 'ok' && !s.hit);
  const directions = { 左:0, 右:0, 上:0, 下:0 };
  for (const {dx,dy} of misses) directions[Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? '左' : '右') : (dy < 0 ? '上' : '下')]++;
  return { shots, typicalGap, radius, medianError:median(distances), p90:distances[Math.ceil(distances.length*.9)-1],
    misses:misses.length, directions, onTarget:distances.filter(d => d <= radius).length };
}
function comparable(a,b) {
  return a.source === 'lab' && b.source === 'lab' && a.mode === b.mode && a.retest === b.retest &&
    a.easy === b.easy && a.width === b.width && a.layout === b.layout;
}
function trend(rows) {
  const group = rows.filter(r => comparable(rows[0],r) && (r.mode !== 'track' || r.samples >= 150));
  if (group.length < 6) return { n:group.length };
  const stats = a => ({ rate:median(a.map(r => 100*r.hits/r.samples)), seconds:median(a.map(r => r.seconds)) });
  return { n:group.length, before:stats(group.slice(3,6)), after:stats(group.slice(0,3)) };
}
module.exports = { labRun, workshopRun, analyzeRun, trend, comparable };
