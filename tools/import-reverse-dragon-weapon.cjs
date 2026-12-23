'use strict';

// First-pass converter for additional Dragon weapons. It reuses the shipped
// weapon rig and motion data, then replaces the gun mesh and material maps.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { readGlb, accessor, emptyMesh, packMesh, pack } = require('../native/tools/skins/lib/glb.cjs');
const { readPng, encodePng } = require('../native/tools/skins/lib/png.cjs');

const repo = path.resolve(__dirname, '..');
const sourceRoot = path.resolve(process.env.REVERSE_SKIN_ROOT || 'F:/无畏契约逆向/exports/skins_full');
const appViewmodels = path.join(repo, 'app/site/aim-viewmodel');

const configs = {
  judge: {
    id: 'dragon-judge', weapon: 'judge', name: 'Dragon Judge（原生转换验证）',
    folder: 'Shotguns__AutoShotgun__Dragon', template: 'judge',
    model: 'ShooterGame/Content/Equippables/Guns/Shotguns/AutoShotgun/Dragon/1P/Models/GN_AutoShotgun_Lv3_Dragon_Skelmesh.glb',
    maps: ['Autoshotgun_Dragon_DF', 'Autoshotgun_Dragon_NM', 'Autoshotgun_Dragon_MRS', 'Autoshotgun_Dragon_AEM'],
    materials: ['Autoshotgun_Dragon_MI', 'DragonMesh_FakeLight_MI', 'DragonFire_Body_MI']
  },
  operator: {
    id: 'dragon-operator', weapon: 'operator', name: 'Dragon Operator（原生转换验证）',
    folder: 'SniperRifles__Boltsniper__Dragon', template: 'rogue-operator',
    model: 'ShooterGame/Content/Equippables/Guns/SniperRifles/Boltsniper/Dragon/1P/Models/GN_Boltsniper_Dragon_Skelmesh.glb',
    maps: ['BoltSniper_Dragon_DF', 'BoltSniper_Dragon_NM', 'BoltSniper_Dragon_MRS', 'BoltSniper_Dragon_AEM'],
    materials: ['BoltSniper_Dragon_MI', 'BoltSniper_Dragon_Scope_MI', 'DragonFire_Scales2_MI', 'Dragon_Autopistol_FireLight2_MI', 'Dragon_Bolt_Wings_MI']
  }
};

function ensure(ok, message) { if (!ok) throw new Error(message); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function writeJson(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); }
function resizePng(png, width, height) {
  if (png.width === width && png.height === height) return png;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sy = Math.min(png.height - 1, Math.floor((y + .5) * png.height / height));
    const sx = Math.min(png.width - 1, Math.floor((x + .5) * png.width / width));
    const from = (sy * png.width + sx) * 4;
    rgba.set(png.rgba.subarray(from, from + 4), (y * width + x) * 4);
  }
  return { width, height, rgba };
}

function addCompatible(target, glb, bones, materials) {
  const sourceBones = glb.json.skins?.[0]?.joints.map(index => glb.json.nodes[index].name) || [];
  const fallback = Math.max(0, bones.indexOf('Root'));
  for (const primitive of glb.json.meshes[0].primitives) {
    const materialName = glb.json.materials[primitive.material]?.name;
    const materialIndex = materials.get(materialName);
    ensure(materialIndex !== undefined, `Unmapped material ${materialName}`);
    const at = primitive.attributes;
    const position = accessor(glb, at.POSITION), normal = accessor(glb, at.NORMAL);
    const uv = accessor(glb, at.TEXCOORD_0), index = accessor(glb, primitive.indices);
    const joints = at.JOINTS_0 ? accessor(glb, at.JOINTS_0) : null;
    const weights = at.WEIGHTS_0 ? accessor(glb, at.WEIGHTS_0) : null;
    const startVertex = target.position.length, startIndex = target.indices.length;
    for (let i = 0; i < position.length; i++) {
      target.position.push([100 * position[i][0], -100 * position[i][2], 100 * position[i][1]]);
      target.normal.push([normal[i][0], -normal[i][2], normal[i][1]]); target.uv.push(uv[i]); target.uv1.push(uv[i]);
      if (!joints || !weights) { target.joints.push([fallback, 0, 0, 0]); target.weights.push([255, 0, 0, 0]); continue; }
      const pairs = joints[i].map((joint, slot) => ({ bone: bones.indexOf(sourceBones[joint]), weight: weights[i][slot] }));
      for (const pair of pairs) if (pair.bone < 0) pair.bone = fallback;
      const sum = pairs.reduce((n, pair) => n + pair.weight, 0) || 1;
      const quant = pairs.map(pair => Math.round(pair.weight * 255 / sum));
      const heaviest = pairs.findIndex(pair => pair.weight === Math.max(...pairs.map(x => x.weight)));
      quant[heaviest] += 255 - quant.reduce((a, b) => a + b, 0);
      target.joints.push(pairs.map(pair => pair.bone)); target.weights.push(quant);
    }
    for (const [i] of index) target.indices.push(startVertex + i);
    target.groups.push({ start: startIndex, count: index.length, materialIndex });
  }
}

function packArchive(blobs, outAssets) {
  const u64 = value => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(value)); return b; };
  const payload = [u64(0), u64(0), u64(0), u64(0), u64(0), u64(blobs.length)];
  for (const [name, bytes] of blobs) { const n = Buffer.from(name); payload.push(u64(n.length), n, u64(bytes.length), bytes); }
  payload.push(u64(0));
  const body = Buffer.concat(payload), sourceKey = Buffer.alloc(8);
  fs.mkdirSync(outAssets, { recursive: true });
  const hashInput = path.join(outAssets, 'hash-input.bin'); fs.writeFileSync(hashInput, Buffer.concat([sourceKey, body]));
  const dll = process.env.XXHASH_DLL || path.join(repo, 'native/build/release/vcpkg_installed/x64-windows/bin/xxhash.dll');
  const run = spawnSync('python', ['-c', 'import ctypes,sys;d=open(sys.argv[1],"rb").read();f=ctypes.CDLL(sys.argv[2]).XXH3_64bits;f.restype=ctypes.c_ulonglong;print(int(f(d,len(d))))', hashInput, dll], { encoding: 'utf8' });
  ensure(run.status === 0, run.stderr || 'XXH3 failed');
  const header = Buffer.alloc(36); header.write('AIMVALPK', 0, 'ascii'); header.writeUInt32LE(1, 8);
  header.writeBigUInt64LE(0n, 12); header.writeBigUInt64LE(BigInt(body.length), 20); header.writeBigUInt64LE(BigInt(run.stdout.trim()), 28);
  fs.rmSync(hashInput, { force: true }); return Buffer.concat([header, body]);
}

function main() {
  const key = process.argv[2] || 'judge'; const cfg = configs[key]; ensure(cfg, `Usage: node tools/import-reverse-dragon-weapon.cjs <judge|operator>`);
  const root = path.join(sourceRoot, cfg.folder), source = path.join(root, cfg.model);
  const template = readJson(path.join(appViewmodels, `${cfg.template}.json`));
  const templateBin = fs.readFileSync(path.join(appViewmodels, `${cfg.template}.bin`));
  const block = name => { const range = template.offsets[name]; ensure(range, `${cfg.template} has no ${name}`); return templateBin.subarray(range[0], range[0] + range[1]); };
  const glb = readGlb(source), mesh = emptyMesh();
  addCompatible(mesh, glb, template.gun.skeleton.names, new Map(cfg.materials.map((name, i) => [name, i])));
  const gun = packMesh(mesh, template.gun.skeleton.names.length);
  const entries = Object.keys(template.offsets).map(name => [name, name === 'gun.mesh' ? gun.blob : block(name)]);
  const binary = pack(entries), outDir = path.join(repo, 'CustomSkins', cfg.id), viewmodel = path.join(outDir, 'viewmodel');
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(viewmodel, { recursive: true }); fs.mkdirSync(path.join(outDir, 'ui'), { recursive: true });
  const maps = {};
  const [dfName, nmName, mrsName, aemName] = cfg.maps;
  const find = name => { const p = path.join(root, 'ShooterGame/Content/Equippables/Guns', key === 'judge' ? 'Shotguns/AutoShotgun/Dragon/1P/Materials' : 'SniperRifles/Boltsniper/Dragon/1P/Materials', name + '.png'); ensure(fs.existsSync(p), p); return readPng(p); };
  const df = find(dfName); const nm = resizePng(find(nmName), df.width, df.height), mrs = resizePng(find(mrsName), df.width, df.height), aem = resizePng(find(aemName), df.width, df.height);
  const size = df.width * df.height * 4, color = Buffer.from(df.rgba), orm = Buffer.alloc(size), emissive = Buffer.alloc(size);
  for (let i = 0; i < size; i += 4) { color[i + 3] = 255; orm[i] = aem.rgba[i]; orm[i + 1] = mrs.rgba[i + 1]; orm[i + 2] = mrs.rgba[i]; orm[i + 3] = 255; const g = aem.rgba[i + 1]; emissive[i] = emissive[i + 1] = emissive[i + 2] = g; emissive[i + 3] = 255; }
  for (const [name, bytes] of [['color', encodePng({ width: df.width, height: df.height, rgba: color })], ['normal', encodePng({ width: nm.width, height: nm.height, rgba: nm.rgba })], ['orm', encodePng({ width: mrs.width, height: mrs.height, rgba: orm })], ['emissive', encodePng({ width: aem.width, height: aem.height, rgba: emissive })]]) { maps[name] = `${cfg.id}-${name}.png`; }
  const body = index => ({ name: `${cfg.id} material ${index}`, baseColorFactor: [1, 1, 1, 1], emissiveFactor: index ? [1.8, .16, .02] : [.02, .006, .002], alphaMode: 'OPAQUE', metalness: 1, roughness: 1, normalScale: 1, normalScaleY: -1, materialMaps: { map: maps.color, normalMap: maps.normal, aoMap: maps.orm, roughnessMap: maps.orm, metalnessMap: maps.orm, emissiveMap: maps.emissive } });
  const manifest = { version: 1, id: cfg.id, weapon: cfg.weapon, name: cfg.name, toViewQuat: template.toViewQuat, camera: template.camera, attach: template.attach, arms: template.arms, gun: { ...gun.meta, skeleton: template.gun.skeleton, texture: maps.color }, anims: template.anims, skin: { id: cfg.id, name: cfg.name, source: 'reverse-export' }, skinMaterials: cfg.materials.map((_, i) => body(i)), offsets: binary.offsets };
  const blobs = [[`aim-viewmodel/${cfg.id}.json`, Buffer.from(JSON.stringify(manifest))], [`aim-viewmodel/${cfg.id}.bin`, binary.bytes]];
  for (const [name, bytes] of [['color', encodePng({ width: df.width, height: df.height, rgba: color })], ['normal', encodePng({ width: nm.width, height: nm.height, rgba: nm.rgba })], ['orm', encodePng({ width: mrs.width, height: mrs.height, rgba: orm })], ['emissive', encodePng({ width: aem.width, height: aem.height, rgba: emissive })]]) blobs.push([`aim-viewmodel/${maps[name]}`, bytes]);
  fs.writeFileSync(path.join(viewmodel, `${cfg.id}.pack`), packArchive(blobs, path.join(repo, 'build/reverse-skins', cfg.id)));
  const scale = Math.min(640 / df.width, 360 / df.height, 1); fs.writeFileSync(path.join(outDir, 'ui/thumbnail.png'), encodePng(resizePng(df, Math.round(df.width * scale), Math.round(df.height * scale))));
  const files = {}; for (const rel of ['ui/thumbnail.png', `viewmodel/${cfg.id}.pack`]) { const bytes = fs.readFileSync(path.join(outDir, rel)); files[rel] = { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }; }
  writeJson(path.join(outDir, 'manifest.json'), { version: 1, id: cfg.id, weapon: cfg.weapon, name: cfg.name, files });
  console.log(`Wrote ${outDir}`); console.log(`Mesh ${manifest.gun.verts} vertices / ${manifest.gun.tris} triangles`); console.log(`Pack ${files[`viewmodel/${cfg.id}.pack`].bytes} bytes`);
}

main();
