'use strict';

const text = v => typeof v === 'string' ? v.trim().slice(0, 320) : '';
// Only local records can provide a launch code. Public revisions and file hashes
// describe different things and must not be compared or substituted for one another.
function localVersion({ item, scene, summary }, source) {
  if (!/^[a-f0-9]{16}$/.test(item?.shareCode) || scene?.shareCode !== item.shareCode) return;
  let doc;
  try { doc = JSON.parse(scene.doc); } catch { return; }
  if (doc?.schemaVersion !== 2 || !doc.rules || !doc.environment) return;
  const { duration, weapon, scoring, playerMovable } = doc.rules;
  return {
    code: item.shareCode, source, name: text(summary?.name || item.name),
    author: text(summary?.author || scene.authorNickname), description: text(item.description),
    origin: text(summary?.origin), hash: text(summary?.version || scene.sceneHash),
    mapId: text(doc.environment.map), seconds: Number.isFinite(duration) && duration > 0 ? duration : null,
    weapon: text(weapon), scoring: text(scoring), movable: typeof playerMovable === 'boolean' ? playerMovable : null,
    difficulty: text(item.difficulty), type: text(item.type),
  };
}

function workshopScenes({ imports, studio, downloads, bundled, catalog }) {
  const cards = [];
  const publicByCode = new Map(catalog.map(item => [item.code, { publicItem: item, versions: [] }]));
  const used = new Set();
  function add(entry, source) {
    const version = localVersion(entry, source);
    if (!version || used.has(version.code)) return;
    used.add(version.code);
    const related = source === 'import' && entry.summary?.source === 'ishoutu' && publicByCode.get(version.origin);
    if (related) related.versions.push(version);
    else cards.push({ versions: [version] });
  }
  for (const entry of studio) add(entry, 'studio');
  for (const entry of downloads) add(entry, 'download');
  for (const entry of imports) add(entry, 'import');
  for (const item of bundled.items) add({ item, scene: bundled.scenes[item.shareCode] }, 'builtin');
  return [...cards, ...publicByCode.values()];
}
module.exports = { workshopScenes };
