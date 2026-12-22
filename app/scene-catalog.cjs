'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ENDPOINT = 'https://ishoutu.cn/prod-api/api/v1/public/val/aimlab/pw/items';
const TARGETS = 'https://ishoutu.cn/prod-api/api/v1/public/val/aimlab/workshop?lang=zh-CN';
const MAX_ITEMS = 5000;
const PAGE_SIZE = 100;
const MAX_BYTES = 8 * 1024 * 1024;
const text = (v, size = 120) => typeof v === 'string' ? v.trim().slice(0, size) : '';
const invalid = () => { throw Error('公开目录格式异常或分页不完整，请稍后重试。'); };

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
function metrics(item) {
  const ratingCount = count(item.ratingCount);
  const rating = Number.isFinite(item.rating) && item.rating > 0 && item.rating <= 5 && ratingCount !== 0 ? item.rating : null;
  return { rating, ratingCount, playersWeek: count(item.playersWeek), plays: count(item.plays) };
}
function target(item) {
  if (typeof item?.code !== 'string' || !/^[a-f0-9]{16}$/.test(item.code) || !text(item.title)) invalid();
  return { code: item.code, title: text(item.title), category: 'ball', official: true,
    updatedTime: text(item.updatedTime, 32), ...metrics(item) };
}

// Use the same allowlist for network data and untrusted on-disk snapshots.
function normalize(item) {
  if (typeof item?.code !== 'string' || !/^[a-f0-9]{16}$/.test(item.code) || !text(item.title) ||
      !['ball', 'map'].includes(item.category) || !Number.isSafeInteger(item.version) || item.version < 1) invalid();
  return {
    code: item.code, title: text(item.title), authorName: text(item.authorName, 80),
    category: item.category, difficulty: text(item.difficulty, 24), mapId: text(item.mapId, 32),
    version: item.version, updatedTime: text(item.updatedTime, 32), ...metrics(item),
    facts: { duration: Number.isFinite(item.facts?.duration) && item.facts.duration > 0 && item.facts.duration <= 3600 ? item.facts.duration : null,
      weapon: text(item.facts?.weapon, 32), scoring: text(item.facts?.scoring, 32), bots: count(item.facts?.bots), balls: count(item.facts?.balls) },
  };
}

async function requestJSON(request, url, signal) {
  const response = await request(url, { credentials: 'omit', redirect: 'error', cache: 'no-store', signal });
  if (!response.ok) throw Error(`公开目录请求失败（HTTP ${response.status}）`);
  let bytes = 0;
  const buffers = [];
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BYTES) invalid();
    buffers.push(chunk);
  }
  const { code, data } = JSON.parse(Buffer.concat(buffers).toString('utf8'));
  if (code !== '00000') invalid();
  return data;
}

async function basicTargets(request) {
  const data = await requestJSON(request, TARGETS, AbortSignal.timeout(15000));
  if (!Array.isArray(data) || data.length > MAX_ITEMS) invalid();
  const rows = data.filter(row => row?.type === 'ball').map(row => target({ code: row.shareCode, title: row.name,
    updatedTime: row.updateTime, rating: row.rating, ratingCount: row.ratingCount, plays: row.playCount, playersWeek: row.playersWeek }));
  if (!rows.length || new Set(rows.map(i => i.code)).size !== rows.length) invalid();
  return rows;
}

async function readPage(request, pageNum, signal) {
  const params = new URLSearchParams({ sort: 'RECOMMEND', pageNum, pageSize: PAGE_SIZE, lang: 'zh-CN' });
  const data = await requestJSON(request, ENDPOINT + '?' + params, signal);
  if (!Array.isArray(data?.list) || data.list.length > PAGE_SIZE ||
      !Number.isSafeInteger(data.total) || data.total < 0 || data.total > MAX_ITEMS) invalid();
  return data;
}

async function collect(request) {
  const signal = AbortSignal.timeout(45000);
  const entries = new Map();
  let total;
  for (let page = 1; page <= 250; page++) {
    const data = await readPage(request, page, signal);
    total ??= data.total;
    if (data.total !== total) invalid();
    const before = entries.size;
    for (const raw of data.list) {
      const item = normalize(raw);
      const prior = entries.get(item.code);
      if (!prior || item.version > prior.version) entries.set(item.code, item);
    }
    if (entries.size === total) return [...entries.values()];
    if (entries.size > total || before === entries.size) invalid();
  }
  invalid();
}

function createCatalog(dir, request, { targets: includeTargets = false } = {}) {
  const file = path.join(dir, 'ishoutu-catalog.json');
  let running;
  const empty = () => ({ source: 'ishoutu', format: 1, syncedAt: 0, items: [], targets: [], targetSyncedAt: 0 });
  function read() {
    try {
      if (fs.statSync(file).size > MAX_BYTES) invalid();
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data?.format !== 1 || data.source !== 'ishoutu' || !Number.isSafeInteger(data.syncedAt) ||
          !Array.isArray(data.items) || data.items.length > MAX_ITEMS) invalid();
      const items = data.items.map(i => ({ ...normalize(i), change: ['new','updated'].includes(i.change) ? i.change : '' }));
      if (new Set(items.map(i => i.code)).size !== items.length) invalid();
      const targets = (data.targets ?? []).map(target);
      if (targets.length > MAX_ITEMS || new Set(targets.map(i => i.code)).size !== targets.length) invalid();
      return { ...empty(), syncedAt: data.syncedAt, items, targets, targetSyncedAt: count(data.targetSyncedAt) || 0 };
    } catch (error) {
      if (error.code === 'ENOENT') return empty();
      return { ...empty(), warning: '目录缓存损坏或版本不兼容，请清理后重新同步。' };
    }
  }
  async function sync() {
    const last = read();
    if (last.warning) throw Error(last.warning);
    const previous = new Map(last.items.map(i => [i.code, i]));
    const [publicResult, targetResult] = await Promise.allSettled([collect(request),
      includeTargets ? basicTargets(request) : Promise.resolve(null)]);
    if (publicResult.status === 'rejected') throw publicResult.reason;
    const items = publicResult.value;
    if (!items.length && previous.size) invalid();
    for (const item of items) {
      const old = previous.get(item.code);
      if (old && item.version < old.version) invalid();
      item.change = !old ? (last.syncedAt ? 'new' : '') :
        item.version !== old.version || item.updatedTime !== old.updatedTime ? 'updated' : '';
    }
    const snapshot = { ...empty(), syncedAt: Date.now(), items, targets: targetResult.value || last.targets,
      targetSyncedAt: targetResult.value ? Date.now() : last.targetSyncedAt };
    const json = JSON.stringify(snapshot);
    if (Buffer.byteLength(json) > MAX_BYTES) invalid();
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp';
    try {
      fs.writeFileSync(tmp, json);
      fs.renameSync(tmp, file);
    } finally { fs.rmSync(tmp, { force: true }); }
    if (targetResult.status === 'rejected') snapshot.targetWarning = '基础小球目录更新失败，已保留上次数据。';
    return snapshot;
  }
  return {
    read,
    refresh() {
      running ??= sync().finally(() => { running = null; });
      return running;
    },
    clear() {
      if (running) throw Error('同步中，请稍后清理。');
      fs.rmSync(file, { force: true });
      return empty();
    },
  };
}
module.exports = { createCatalog };
