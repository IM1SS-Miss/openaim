'use strict';
const { createHash } = require('node:crypto');
const { catalog: baselines, practice, selectBaseline, selectPractice } = require('./personal-coach-scenes.cjs');

const text = v => typeof v === 'string' ? v.trim().slice(0, 320) : '';
function review(set, code) {
  const baseline = baselines.find(x => x.reviewed && x.shareCode === code);
  const exercise = practice.find(x => x.shareCode === code);
  if (!baseline && !exercise) return 'unreviewed';
  const result = baseline ? selectBaseline(set, baseline.ability, 'initial') : selectPractice(set, exercise.ability);
  if (!result.scene) return 'changed';
  return baseline ? 'baseline' : 'practice';
}

// Only local records can provide a launch code. Public revisions and file hashes
// describe different things and must not be compared or substituted for one another.
function localVersion({ item, scene, summary }, source) {
  if (!/^[a-f0-9]{16}$/.test(item?.shareCode) || scene?.shareCode !== item.shareCode) return;
  if (typeof scene.doc !== 'string' || (source === 'import' && !text(summary?.version))) return;
  let doc;
  try { doc = JSON.parse(scene.doc); } catch { return; }
  if (doc?.schemaVersion !== 2 || !doc.rules || !doc.environment) return;
  const { duration, weapon, scoring, playerMovable } = doc.rules;
  return {
    code: item.shareCode, source, name: text(summary?.name || item.name),
    author: text(summary?.author || scene.authorNickname), description: text(item.description),
    origin: text(summary?.origin),
    // The import library computes a canonical digest. Other sources may reuse a sceneHash after editing.
    hash: source === 'import' ? summary.version : createHash('sha256').update(scene.doc).digest('hex'),
    category: doc.environment.map ? 'map' : item.type === 'ball' || (Array.isArray(doc.actors) && doc.actors.length &&
      doc.actors.every(a => a?.body?.shape === 'sphere')) ? 'ball' : 'arena',
    mapId: text(doc.environment.map), seconds: Number.isFinite(duration) && duration > 0 ? duration : null,
    weapon: text(weapon), scoring: text(scoring), movable: typeof playerMovable === 'boolean' ? playerMovable : null,
    difficulty: text(item.difficulty), type: text(item.type),
  };
}

// Match the game server's first-hit order, even when the winning copy is unreadable.
function localVersions({ imports, studio, downloads, bundled, targets = [], transient = [] }, codes) {
  const used = new Set(transient.map(e => e?.item?.shareCode));
  const versions = [];
  function add(entry, source) {
    const code = entry?.item?.shareCode;
    if (!code) return;
    if (used.has(code) || (codes && !codes.has(code))) return;
    used.add(code);
    const version = localVersion(entry, source);
    if (!version) return;
    version.review = source === 'builtin' ? review(bundled, code) : 'unreviewed';
    versions.push(version);
  }
  for (const entry of studio) add(entry, 'studio');
  for (const entry of downloads) add(entry, 'download');
  for (const entry of imports) add(entry, 'import');
  for (const item of bundled.items) add({ item, scene: bundled.scenes[item.shareCode] }, 'builtin');
  for (const entry of targets) add(entry, 'target');
  return versions;
}

function workshopScenes(data) {
  const cards = [];
  const publicByCode = new Map(data.catalog.map(item => [item.code, { publicItem: item, versions: [] }]));
  const basics = new Map((data.basicCatalog || []).map(i => [i.code, i]));
  const ishoutu = new Set(data.imports.filter(e => e?.summary?.source === 'ishoutu').map(e => e.item?.shareCode));
  for (const version of localVersions(data)) {
    const related = version.source === 'import' && ishoutu.has(version.code) && publicByCode.get(version.origin);
    if (version.source === 'target' && basics.has(version.code)) {
      cards.push({ publicItem: basics.get(version.code), versions: [version] });
      basics.delete(version.code);
    } else if (related) related.versions.push(version);
    else cards.push({ versions: [version] });
  }
  return [...cards, ...publicByCode.values(), ...Array.from(basics.values(), publicItem => ({ publicItem, versions: [] }))];
}
module.exports = { workshopScenes, localVersions };
