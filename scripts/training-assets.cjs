'use strict';
// Read only. Never execute code from a supplement or ship it with the app.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const maps = { Haven: 'triad', Sunset: 'juliett', Split: 'bonsai', Ascent: 'ascent' };
const guns = { Vandal: 'viewmodel', Phantom: 'phantom', Sheriff: 'sheriff', Operator: 'operator' };

function check(ok, context) {
  if (!ok) throw new Error('无法通过资源检查：' + context);
}
const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
function verify(dir, required) {
  const base = fs.realpathSync(dir);
  const manifest = json(fs.readFileSync(path.join(base, 'manifest.json')));
  const { files, summary } = manifest;
  check(manifest.schema_version === '1.0' && Array.isArray(files) &&
    files.length > 0 && files.length === summary.file_count, 'manifest.json');
  const seen = new Set();
  const docs = new Map();
  let bytes = 0;
  for (const row of files) {
    const key = row.path;
    check(typeof key === 'string' && !/[\\:\0]/.test(key) &&
      key.split('/').every(part => part && part !== '.' && part !== '..') &&
      !seen.has(key.toLowerCase()), '重复或非法路径 ' + key);
    seen.add(key.toLowerCase());
    const file = fs.realpathSync(path.join(base, key));
    const relative = path.relative(base, file);
    check(relative && !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..', key);
    const stat = fs.statSync(file);
    check(stat.isFile() && stat.size === row.bytes, key + ' 大小');
    const buffer = fs.readFileSync(file);
    check(createHash('sha256').update(buffer).digest('hex') === row.sha256, key + ' SHA-256');
    if (required.includes(key)) docs.set(key, json(buffer));
    bytes += buffer.length;
  }
  check(bytes === summary.total_bytes, '清单总字节数');
  for (const key of required) check(docs.has(key), '未登记 ' + key);
  return { docs, files: files.length, bytes, versions: manifest.versions };
}

function collision(doc, id) {
  check(doc.map === id && doc.space === 'studio-m' && doc.prims.length, id);
  for (const p of doc.prims) {
    check(p.verts > 0 && p.tris > 0 && p.pos.length === p.verts * 3 &&
      p.pos.every(Number.isFinite) && p.idx.length === p.tris * 3 &&
      p.idx.every(i => Number.isInteger(i) && i >= 0 && i < p.verts), id + '/' + p.name);
  }
  const counts = {};
  for (const [key, s] of Object.entries(doc.sets)) {
    check(s.prim.length === s.count && s.m.length === 12 * s.count && s.m.every(Number.isFinite) &&
      s.prim.every(i => Number.isInteger(i) && doc.prims[i]) &&
      s.prim.reduce((n, i) => n + doc.prims[i].tris, 0) === s.tris, id + '/' + key);
    counts[key] = s.tris;
  }
  check(counts.pawn && counts.projectile && doc.walkSets.includes('pawn'), id + ' 碰撞通道');
  return counts;
}

function viewmodel(name) {
  const dir = ['app/site', 'base'].map(x => path.join(root, x, 'aim-viewmodel'))
    .find(x => fs.existsSync(path.join(x, name + '.json')));
  check(dir, name);
  const file = path.join(dir, name);
  const doc = json(fs.readFileSync(file + '.json'));
  const size = fs.statSync(file + '.bin').size;
  for (const [key, [start, length]] of Object.entries(doc.offsets)) {
    check(Number.isSafeInteger(start) && start >= 0 && Number.isSafeInteger(length) &&
      length > 0 && start + length <= size, name + '/' + key);
  }
  const clips = name.endsWith('.equip') ? ['arms', 'gun'] :
    ['armsIdle', 'armsWalk', 'armsFire', 'gunFire', 'armsReload', 'gunReload'];
  const animations = {};
  for (const key of clips) {
    const clip = (doc.anims ?? doc)[key];
    check(clip?.frames > 0 && clip.duration > 0 && doc.offsets[key + '.anim'], name + '/' + key);
    animations[key] = { frames: clip.frames, seconds: clip.duration };
  }
  return { source: path.relative(root, file).split(path.sep).join('/'), animations };
}

function inventory() {
  const result = { maps: {}, weapons: {} };
  for (const [name, id] of Object.entries(maps)) {
    const file = path.join(root, 'app/site/aim-maps', id);
    const fd = fs.openSync(file + '.glb', 'r');
    try {
      const header = Buffer.alloc(12);
      check(fs.readSync(fd, header) === 12 && header.toString('ascii', 0, 4) === 'glTF' &&
        header.readUInt32LE(4) === 2 && header.readUInt32LE(8) === fs.fstatSync(fd).size, id + '.glb');
    } finally { fs.closeSync(fd); }
    result.maps[name] = { id, triangles: collision(json(fs.readFileSync(file + '.collision.json')), id) };
  }
  for (const [name, id] of Object.entries(guns)) {
    result.weapons[name] = { main: viewmodel(id), equip: viewmodel(id + '.equip') };
  }
  return result;
}

function audit(dir) {
  const result = inventory();
  if (!dir) return result;
  const keys = ['tasks.json', 'maps/dependencies/unresolved_278_summary.json',
    'skeletons/validation_report.json', 'animations/export_animation_scan.json'];
  const { docs, ...pack } = verify(dir, keys);
  const [{ tasks }, { target_maps }, { statistics }, { totals }] = keys.map(k => docs.get(k));
  const status = { complete: [], partial: [], missing: [] };
  const expected = new Set([17, 24].flatMap((n, i) =>
    Array.from({ length: n }, (_, j) => '01' + (4 + i) + '-' + String(j + 1).padStart(2, '0'))));
  for (const t of tasks) {
    check(expected.delete(t.id) && Object.hasOwn(status, t.status), t.id);
    status[t.status].push(t.id);
  }
  check(!expected.size, [...expected].join(', '));
  for (const [name, map] of Object.entries(result.maps)) {
    const row = target_maps[name];
    check(row.map_dir.toLowerCase() === map.id && Number.isSafeInteger(row.total) && row.total >= 0 &&
      Object.values(row.status_counts).reduce((a, b) => a + b, 0) === row.total, name);
    map.unresolvedReferences = row.total;
  }
  check(statistics.glb_count === totals.glb_files &&
    statistics.game_animation_clips_found === totals.game_animation_clip_count_found, '动画统计');
  result.supplement = { ...pack, status, reportedClips: totals.game_animation_clip_count_found,
    bindMismatches: statistics.character_bind_mismatch_records, blockedActions: statistics.gap_manifest_blocked_total };
  return result;
}
if (require.main === module) {
  try { console.log(JSON.stringify(audit(process.argv[2]), null, 2)); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { inventory, collision, verify, audit };
