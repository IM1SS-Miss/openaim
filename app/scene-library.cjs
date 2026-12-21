'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const LIMIT = 8 * 1024 * 1024;
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const label = (v, max = 80) => typeof v === 'string' ? v.replace(/[<>\x00-\x1f]/g, ' ').trim().slice(0, max) : '';
const vector = v => object(v) && ['x', 'y', 'z'].every(k => Number.isFinite(v[k]) && Math.abs(v[k]) <= 100000);
const digest = v => crypto.createHash('sha256').update(v).digest('hex');
function canonical(v, depth = 0) {
  if (depth > 48 || (typeof v === 'number' && !Number.isFinite(v))) throw Error('场景数据超出范围');
  if (Array.isArray(v)) return v.map(x => canonical(x, depth + 1));
  if (!object(v)) return v;
  const out = Object.create(null);
  for (const k of Object.keys(v).sort()) {
    if (['__proto__', 'constructor', 'prototype'].includes(k)) throw Error('场景包含无效属性');
    out[k] = canonical(v[k], depth + 1);
  }
  return out;
}
function parse(text) {
  try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw Error('无法解析 JSON，请选择完整的场景文件'); }
}
function validate(doc, maps) {
  if (doc?.schemaVersion !== 2) throw Error('仅支持 v2 场景，请从编辑器导出 JSON');
  const { meta, rules, environment, playerSpawn, blocks, actors, spawners, dispatchers = [] } = doc;
  if (!object(meta) || !object(environment) || !vector(playerSpawn?.position)) throw Error('缺少场景信息、环境或有效出生点');
  if (environment.map != null && !maps.has(environment.map)) throw Error('本地没有此地图资源');
  if (!object(rules) || rules.studioRecord || !Number.isFinite(rules.duration) || rules.duration <= 0 || rules.duration > 3600 ||
      !['clicking', 'tracking'].includes(rules.scoring) || !label(rules.weapon)) throw Error('不支持此训练规则、武器或时长');
  for (const [list, max] of [[blocks, 20000], [actors, 512], [spawners, 2048], [dispatchers, 512]]) {
    if (!Array.isArray(list) || list.length > max || list.some(x => !object(x) || !label(x.id)) ||
        new Set(list.map(x => x.id)).size !== list.length) throw Error('场景对象列表无效、超限或编号重复');
  }
  if (blocks.some(x => !vector(x.position) || !vector(x.size))) throw Error('地块位置或大小无效');
  if (!actors.length || actors.some(x => !Array.isArray(x.behaviors)) || (!spawners.length && !dispatchers.length)) {
    throw Error('请先在编辑器中设置敌人和出场方式');
  }
  const ids = new Set(actors.map(a => a.id));
  if (spawners.some(x => !ids.has(x.actorTemplateId) || !vector(x.position) || !vector(x.size)) ||
      dispatchers.some(x => !Array.isArray(x.routes) || !x.routes.length || x.routes.some(r => !ids.has(r?.templateId)))) {
    throw Error('生成器或调度器引用的敌人或位置无效');
  }
  if ([...spawners, ...dispatchers].some(x => !Number.isInteger(x.maxAlive) || x.maxAlive < 1 || x.maxAlive > 256)) {
    throw Error('同时出场数量超出范围');
  }
}

// Only the original file and origin are persisted. Rebuild every runtime field on read;
// a foreign shareCode or ranked flag must never become a local training identity.
function compile(raw, source, maps, at) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > LIMIT) throw Error('请选择不超过 8 MB 的 JSON 文件');
  if (!['file', 'ishoutu'].includes(source)) throw Error('请选择有效来源');
  const input = parse(raw);
  const pkg = object(input?.item) && object(input.scene);
  const item = pkg ? input.item : {}, scene = pkg ? input.scene : {};
  if (pkg && item.shareCode && scene.shareCode && item.shareCode !== scene.shareCode) throw Error('场景包分享码不一致');
  const doc = pkg ? (typeof scene.doc === 'string' ? parse(scene.doc) : scene.doc) : input;
  const normalized = canonical(doc);
  validate(doc, maps);
  const origin = label(scene.shareCode || item.shareCode || doc.meta.id, 160);
  const version = digest(JSON.stringify(normalized));
  const code = digest(JSON.stringify(['import-v1', source, origin, version])).slice(0, 16);
  const name = label(item.name || scene.name || doc.meta.name) || '未命名场景';
  const author = label(scene.authorNickname || doc.meta.authorNickname || doc.meta.author) || '未知作者';
  const mapId = doc.environment.map || null;
  const type = ['aim','hold','flash','moment','basic'].includes(item.type) ? item.type : mapId ? 'aim' : 'basic';
  const sceneKey = `import-${code}`;
  doc.meta.id = sceneKey;
  const text = JSON.stringify(doc);
  const common = { name: `${name} · ${code.slice(0, 6)}`, description: label(item.description || scene.description || doc.meta.description, 300),
    shareCode: code, sceneKey, docBytes: Buffer.byteLength(text), playCount: 0, createTime: at, updateTime: at };
  return {
    summary: { code, name, author, origin, source, version, mapId, seconds: doc.rules.duration, at },
    item: { ...common, mapId, type, sort: 90, status: 1, featured: false, parSeconds: doc.rules.moment?.parSeconds || null,
      difficulty: ['easy', 'normal', 'hard', 'extreme'].includes(item.difficulty) ? item.difficulty : '' },
    scene: { ...common, schemaVersion: 2, authorNickname: author, authorUid: 'local', blockCount: doc.blocks.length,
      doc: text, sceneHash: digest(text).slice(0, 16) },
  };
}

function createLibrary(dir, maps, reserved = () => false) {
  const entries = new Map();
  const file = code => path.join(dir, `${code}.json`);
  const limit = 64 * 1024 * 1024;
  let used = 0, skipped = 0;
  function read(code) {
    if (fs.statSync(file(code)).size > limit) throw Error('文件过大');
    const data = parse(fs.readFileSync(file(code), 'utf8'));
    if (data?.format !== 1 || typeof data.at !== 'string') throw Error('不支持此存档版本');
    const entry = compile(data.raw, data.source, maps, data.at);
    if (entry.item.shareCode !== code) throw Error('场景版本已改变');
    return { entry, raw: data.raw };
  }
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (!/^[a-f0-9]{16}\.json$/.test(name)) continue;
      const code = name.slice(0, 16);
      try {
        const { entry } = read(code);
        const bytes = fs.statSync(file(code)).size;
        if (used + bytes > limit || reserved(code)) { skipped++; continue; }
        entries.set(code, entry);
        used += bytes;
      } catch { skipped++; }
    }
  }
  function requireEntry(code) {
    if (!entries.has(code)) throw Error('场景已移除');
  }
  return {
    has: code => entries.has(code),
    all: () => [...entries.values()],
    list: () => ({ skipped, items: [...entries.values()].map(e => e.summary).sort((a,b) => b.at.localeCompare(a.at)) }),
    add(raw, source) {
      const at = new Date().toISOString();
      const entry = compile(raw, source, maps, at);
      const code = entry.item.shareCode;
      if (reserved(code)) throw Error('本地已有其他同编号场景');
      if (entries.has(code)) return { code, duplicate: true };
      const data = JSON.stringify({ format: 1, at, source, raw });
      const bytes = Buffer.byteLength(data);
      if (used + bytes > limit) throw Error('导入库已达 64 MB，请先导出并移除旧场景');
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(file(code))) throw Error('已有同编号文件，请检查导入库');
      const tmp = file(code) + '.tmp';
      fs.writeFileSync(tmp, data);
      fs.renameSync(tmp, file(code));
      used += bytes;
      entries.set(code, entry);
      return { code, duplicate: false };
    },
    exportRaw(code) { requireEntry(code); return read(code).raw; },
    remove(code) {
      requireEntry(code);
      const bytes = fs.statSync(file(code)).size;
      fs.unlinkSync(file(code));
      entries.delete(code);
      used -= bytes;
    },
  };
}
module.exports = { createLibrary, compile, LIMIT };
