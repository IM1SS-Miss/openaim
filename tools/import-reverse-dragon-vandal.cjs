'use strict';

// Converts the exported 1P Dragon Vandal GLB into the openVaim custom viewmodel
// archive format. The source contains the gun mesh and materials, while the
// shipped Vandal pack supplies the compatible arms, animation clips and rig.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { readGlb, accessor, emptyMesh, packMesh, pack } = require('../native/tools/skins/lib/glb.cjs');
const { readPng, encodePng } = require('../native/tools/skins/lib/png.cjs');

const repo = path.resolve(__dirname, '..');
const sourceRoot = path.resolve(process.env.REVERSE_SKIN_ROOT || 'F:/无畏契约逆向/exports/skins_full/Rifles__AK__Dragon');
const sourceBase = path.join(sourceRoot, 'ShooterGame/Content/Equippables/Guns/Rifles/AK/Dragon/1P');
const appViewmodels = path.join(repo, 'app/site/aim-viewmodel');
const id = 'dragon-vandal';
const outDir = path.join(repo, 'CustomSkins', id);
const viewmodelDir = path.join(outDir, 'viewmodel');
const outAssets = path.join(repo, 'build/reverse-skins', id);

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

function sourceFile(...parts) {
  const file = path.join(sourceBase, ...parts);
  ensure(fs.existsSync(file), `Missing reverse export: ${file}`);
  return file;
}

function resizePng(png, width, height) {
  if (png.width === width && png.height === height) return png;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(png.height - 1, Math.floor((y + 0.5) * png.height / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(png.width - 1, Math.floor((x + 0.5) * png.width / width));
      const from = (sy * png.width + sx) * 4;
      rgba.set(png.rgba.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}

function makeMaps() {
  const df = readPng(sourceFile('Materials/AK_Dragon_DF.png'));
  const nm = resizePng(readPng(sourceFile('Materials/AK_Dragon_NM.png')), df.width, df.height);
  const mrs = resizePng(readPng(sourceFile('Materials/AK_Dragon_MRS.png')), df.width, df.height);
  const aem = resizePng(readPng(sourceFile('Materials/AK_Dragon_AEM.png')), df.width, df.height);
  const size = df.width * df.height * 4;
  const color = Buffer.from(df.rgba);
  const orm = Buffer.alloc(size);
  const emissive = Buffer.alloc(size);
  for (let i = 0; i < size; i += 4) {
    color[i + 3] = 255;
    orm[i] = aem.rgba[i];
    orm[i + 1] = mrs.rgba[i + 1];
    orm[i + 2] = mrs.rgba[i];
    orm[i + 3] = 255;
    const glow = aem.rgba[i + 1];
    emissive[i] = glow;
    emissive[i + 1] = glow;
    emissive[i + 2] = glow;
    emissive[i + 3] = 255;
  }
  return {
    color: encodePng({ width: df.width, height: df.height, rgba: color }),
    normal: encodePng({ width: nm.width, height: nm.height, rgba: nm.rgba }),
    orm: encodePng({ width: mrs.width, height: mrs.height, rgba: orm }),
    emissive: encodePng({ width: aem.width, height: aem.height, rgba: emissive }),
    thumbnail: (() => {
      const scale = Math.min(640 / df.width, 360 / df.height, 1);
      return encodePng(resizePng(df, Math.max(1, Math.round(df.width * scale)),
        Math.max(1, Math.round(df.height * scale))));
    })()
  };
}

// Some UE exports keep decorative pieces on the shared player skeleton. Those
// bones are absent from the openVaim Vandal rig. Pinning those vertices to the
// weapon root keeps the skin loadable while preserving the gun-specific bones.
function addDragonGlb(target, glb, bones, materials) {
  const sourceBones = glb.json.skins?.[0]?.joints.map(index => glb.json.nodes[index].name) || [];
  const fallback = bones.indexOf('Root');
  for (const primitive of glb.json.meshes[0].primitives) {
    const materialName = glb.json.materials[primitive.material]?.name;
    const materialIndex = materials.get(materialName);
    ensure(materialIndex !== undefined, `Unmapped Dragon material ${materialName}`);
    const at = primitive.attributes;
    const position = accessor(glb, at.POSITION);
    const normal = accessor(glb, at.NORMAL);
    const uv = accessor(glb, at.TEXCOORD_0);
    const index = accessor(glb, primitive.indices);
    const joints = at.JOINTS_0 ? accessor(glb, at.JOINTS_0) : null;
    const weights = at.WEIGHTS_0 ? accessor(glb, at.WEIGHTS_0) : null;
    const startVertex = target.position.length;
    const startIndex = target.indices.length;
    for (let i = 0; i < position.length; i++) {
      target.position.push([100 * position[i][0], -100 * position[i][2], 100 * position[i][1]]);
      target.normal.push([normal[i][0], -normal[i][2], normal[i][1]]);
      target.uv.push(uv[i]);
      target.uv1.push(uv[i]);
      if (!joints || !weights) {
        target.joints.push([fallback, 0, 0, 0]);
        target.weights.push([255, 0, 0, 0]);
        continue;
      }
      const pairs = joints[i].map((joint, slot) => ({
        bone: bones.indexOf(sourceBones[joint]),
        weight: weights[i][slot]
      }));
      for (const pair of pairs) if (pair.bone < 0) pair.bone = fallback;
      const sum = pairs.reduce((n, pair) => n + pair.weight, 0) || 1;
      const quant = pairs.map(pair => Math.round(pair.weight * 255 / sum));
      const heaviest = pairs.findIndex(pair => pair.weight === Math.max(...pairs.map(x => x.weight)));
      quant[heaviest] += 255 - quant.reduce((a, b) => a + b, 0);
      target.joints.push(pairs.map(pair => pair.bone));
      target.weights.push(quant);
    }
    for (const [i] of index) target.indices.push(startVertex + i);
    target.groups.push({ start: startIndex, count: index.length, materialIndex });
  }
}

function buildModel() {
  const template = readJson(path.join(appViewmodels, 'default-vandal.json'));
  const templateBin = fs.readFileSync(path.join(appViewmodels, 'default-vandal.bin'));
  const block = key => {
    const [at, size] = template.offsets[key];
    return templateBin.subarray(at, at + size);
  };
  const source = readGlb(sourceFile('Models/GN_AK_Dragon_Skelmesh.glb'));
  const mesh = emptyMesh();
  const materials = new Map([
    ['AK_Dragon_MI', 0],
    ['Dragon_AK_Idle_Fire2_MI', 1],
    ['Dragon_AK_Idle_Fire1_MI', 2],
    ['Dragon_AK_Idle_Light_MI', 3]
  ]);
  addDragonGlb(mesh, source, template.gun.skeleton.names, materials);
  const packedGun = packMesh(mesh, template.gun.skeleton.names.length);
  const entries = [
    ['gun.mesh', packedGun.blob],
    ['arms.mesh', block('arms.mesh')],
    ['magazine.mesh', block('magazine.mesh')],
    ['magazineSpare.mesh', block('magazineSpare.mesh')],
    ['armsIdle.anim', block('armsIdle.anim')],
    ['armsFire.anim', block('armsFire.anim')],
    ['armsWalk.anim', block('armsWalk.anim')],
    ['armsAds.anim', block('armsAds.anim')],
    ['armsReload.anim', block('armsReload.anim')],
    ['armsInspect.anim', block('armsInspect.anim')],
    ['gunFire.anim', block('gunFire.anim')],
    ['gunReload.anim', block('gunReload.anim')],
    ['gunIdle.anim', block('gunIdle.anim')]
  ];
  const binary = pack(entries);
  const maps = makeMaps();
  const mapNames = {
    color: `${id}-color.png`,
    normal: `${id}-normal.png`,
    orm: `${id}-orm.png`,
    emissive: `${id}-emissive.png`
  };
  const bodyMaterial = (name, emissiveFactor = [0, 0, 0]) => ({
    name,
    baseColorFactor: [1, 1, 1, 1],
    emissiveFactor,
    alphaMode: 'OPAQUE',
    metalness: 1,
    roughness: 1,
    normalScale: 1,
    normalScaleY: -1,
    materialMaps: {
      map: mapNames.color,
      normalMap: mapNames.normal,
      aoMap: mapNames.orm,
      roughnessMap: mapNames.orm,
      metalnessMap: mapNames.orm,
      emissiveMap: mapNames.emissive
    }
  });
  const glowMaterial = (name, factor) => ({
    name,
    baseColorFactor: [0, 0, 0, 1],
    emissiveFactor: factor,
    alphaMode: 'OPAQUE',
    metalness: 0,
    roughness: 1,
    normalScale: 1,
    materialMaps: { emissiveMap: mapNames.emissive }
  });
  const manifest = {
    version: 1,
    id,
    weapon: 'vandal',
    name: 'Dragon Vandal（原生转换验证）',
    toViewQuat: template.toViewQuat,
    camera: template.camera,
    attach: template.attach,
    arms: template.arms,
    gun: { ...packedGun.meta, skeleton: template.gun.skeleton, texture: mapNames.color },
    anims: template.anims,
    vandalMotion: { reloadSeconds: 2.5, inspectBlendIn: 0.22, inspectBlendOut: 0.18 },
    skin: { id, name: 'Dragon Vandal', source: 'reverse-export' },
    skinMaterials: [
      bodyMaterial('Dragon body', [0.02, 0.008, 0.004]),
      glowMaterial('Dragon fire 2', [2.2, 0.18, 0.03]),
      glowMaterial('Dragon fire 1', [1.6, 0.05, 0.01]),
      glowMaterial('Dragon light', [0.8, 0.02, 0.005])
    ],
    offsets: binary.offsets
  };
  return { manifest, binary, maps };
}

function packArchive(blobs) {
  const payload = [];
  const u64 = value => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(value));
    return b;
  };
  // Empty generic scene. The viewmodel loader consumes the named blobs below.
  payload.push(u64(0), u64(0), u64(0), u64(0), u64(0));
  payload.push(u64(blobs.length));
  for (const [name, bytes] of blobs) {
    const n = Buffer.from(name);
    payload.push(u64(n.length), n, u64(bytes.length), bytes);
  }
  payload.push(u64(0));
  const body = Buffer.concat(payload);
  const sourceKey = Buffer.alloc(8);
  const hashInput = Buffer.concat([sourceKey, body]);
  const py = [
    '-c',
    'import ctypes,sys; d=open(sys.argv[1],"rb").read(); f=ctypes.CDLL(sys.argv[2]).XXH3_64bits; f.restype=ctypes.c_ulonglong; print(int(f(d,len(d))))',
    path.join(outAssets, 'hash-input.bin'),
    process.env.XXHASH_DLL || path.join(repo, 'native/build/release/vcpkg_installed/x64-windows/bin/xxhash.dll')
  ];
  fs.mkdirSync(outAssets, { recursive: true });
  fs.writeFileSync(py[2], hashInput);
  const hashRun = spawnSync('python', py, { encoding: 'utf8' });
  ensure(hashRun.status === 0, 'Unable to calculate XXH3 checksum: ' + (hashRun.stderr || 'python failed'));
  const checksum = BigInt(hashRun.stdout.trim());
  const header = Buffer.alloc(36);
  header.write('AIMVALPK', 0, 'ascii');
  header.writeUInt32LE(1, 8);
  header.writeBigUInt64LE(0n, 12);
  header.writeBigUInt64LE(BigInt(body.length), 20);
  header.writeBigUInt64LE(checksum, 28);
  return Buffer.concat([header, body]);
}

function main() {
  const { manifest, binary, maps } = buildModel();
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(viewmodelDir, { recursive: true });
  fs.mkdirSync(path.join(outDir, 'ui'), { recursive: true });
  const blobs = [
    [`aim-viewmodel/${id}.json`, Buffer.from(JSON.stringify(manifest))],
    [`aim-viewmodel/${id}.bin`, binary.bytes],
    [`aim-viewmodel/${id}-color.png`, maps.color],
    [`aim-viewmodel/${id}-normal.png`, maps.normal],
    [`aim-viewmodel/${id}-orm.png`, maps.orm],
    [`aim-viewmodel/${id}-emissive.png`, maps.emissive]
  ];
  fs.writeFileSync(path.join(viewmodelDir, `${id}.pack`), packArchive(blobs));
  fs.writeFileSync(path.join(outDir, 'ui/thumbnail.png'), maps.thumbnail);
  const files = {};
  for (const rel of [`ui/thumbnail.png`, `viewmodel/${id}.pack`]) {
    const bytes = fs.readFileSync(path.join(outDir, rel));
    files[rel] = { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  }
  writeJson(path.join(outDir, 'manifest.json'), { version: 1, id, weapon: 'vandal', name: 'Dragon Vandal（原生转换验证）', files });
  fs.rmSync(path.join(outAssets, 'hash-input.bin'), { force: true });
  console.log(`Wrote ${path.relative(repo, outDir)}`);
  console.log(`Mesh ${manifest.gun.verts} vertices / ${manifest.gun.tris} triangles`);
  console.log(`Pack ${files[`viewmodel/${id}.pack`].bytes} bytes`);
}

main();
