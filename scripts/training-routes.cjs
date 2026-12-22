'use strict';
// Offline Studio geometry checks for the coach catalog, including preaim candidates.
const fs = require('node:fs');
const path = require('node:path');
const { catalog, practice } = require('../app/personal-coach-scenes.cjs');
const read = file => JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8').replace(/^\uFEFF/, ''));
const tolerance = 0.15; // metres, review threshold only. Never snap or change a training point.

function inspect(doc, map, pathBlocked) {
  if (doc.environment.map !== map.id) throw new Error('场景与地图不匹配');
  const result = { map: map.id, points: 0, segments: 0, review: [], errors: [] };
  const items = [];
  for (const b of doc.blocks) {
    if (!b.collidable || b.shape === 'plane') continue;
    if (b.shape !== 'box') throw new Error('待检查的碰撞形状 ' + b.id);
    items.push({ kind: 'block', shape: 'box', x: b.position.x, y: b.position.y - b.size.y / 2,
      z: b.position.z, turn: (b.rotationY ?? 0) * 180 / Math.PI, w: b.size.x, h: b.size.y,
      d: b.size.z, transparent: b.transparent });
  }
  // Transparent drill barriers constrain the player, not the peeking actors.
  const drill = { items: items.filter(b => !b.transparent) };
  function point(label, p) {
    if (![p?.x, p?.y, p?.z].every(Number.isFinite)) throw new Error('无效坐标 ' + label);
    result.points++;
    const { x, y, z } = p;
    const levels = map.standAt(x, z);
    const near = h => Math.abs(h - y) <= tolerance;
    if (!levels.some(near)) {
      const tops = map.topsAt(x, z);
      const hasTop = tops.some(near);
      const row = { label, position: p, levels, tops, reason: hasTop ? 'surface-only' : 'unsupported' };
      (hasTop ? result.review : result.errors).push(row);
    }
  }
  point('player', doc.playerSpawn.position);
  const start = doc.playerSpawn.position;
  const exits = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => {
    const end = { x: start.x + dx * 0.5, y: start.y, z: start.z + dz * 0.5 };
    return !pathBlocked({ items }, map.standAt, start, end) &&
      !map.wall(start.x, start.y + 1, start.z, end.x, end.y + 1, end.z);
  });
  result.clearStartDirections = exits.length;
  if (!exits.length) result.errors.push({ label: 'player', position: start, reason: 'no-exit' });
  for (const spawner of doc.spawners) {
    if (spawner.kind !== 'fixed') throw new Error('待检查的出生方式 ' + spawner.id);
    point(spawner.id, spawner.position);
  }
  for (const actor of doc.actors) {
    for (const behavior of actor.behaviors) {
      if (behavior.kind !== 'cross') continue;
      const route = behavior.waypoints;
      if (route.length < 2) throw new Error('缺少横移路点 ' + actor.id);
      for (const [i, p] of route.entries()) {
        const label = actor.id + '/' + i;
        point(label, p);
        if (!i) continue;
        result.segments++;
        const a = route[i - 1];
        const blocked = pathBlocked(drill, map.standAt, a, p);
        if (blocked) result.errors.push({ label, reason: 'path-blocked', from: a, to: p, blocked });
        // Studio wall() tests a short step, not a long ray. Sample the centre line at torso height.
        const count = Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 0.25);
        const at = j => [a.x + (p.x - a.x) * j / count, a.y + 1 + (p.y - a.y) * j / count,
          a.z + (p.z - a.z) * j / count];
        for (let j = 1; j <= count; j++) {
          if (!map.wall(...at(j - 1), ...at(j))) continue;
          result.errors.push({ label, reason: 'wall', from: at(j - 1), to: at(j) });
          break;
        }
      }
    }
  }
  return result;
}

async function routes() {
  const { loadMap } = await import('../app/studio/map-data.js');
  const { pathBlocked } = await import('../app/studio/drill.js');
  const maps = new Map(), results = [];
  for (const { file, mapId, shareCode, reviewed } of [...catalog, ...practice]) {
    if (!mapId || !file) continue;
    const { scene, item } = read('scenarios/' + file);
    if (shareCode !== item.shareCode || item.mapId !== mapId) throw new Error('目录错配 ' + file);
    if (!maps.has(mapId)) maps.set(mapId, await loadMap(mapId, url => read('app/site' + url)));
    const doc = typeof scene.doc === 'string' ? JSON.parse(scene.doc) : scene.doc;
    results.push({ file, reviewed, ...inspect(doc, maps.get(mapId), pathBlocked) });
  }
  return results;
}

if (require.main === module) routes().then(results => {
  console.log(JSON.stringify({ tolerance, results }, null, 2));
  if (results.some(r => r.errors.length)) process.exitCode = 1;
}).catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { inspect, routes };
