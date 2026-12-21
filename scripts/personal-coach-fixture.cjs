const fs = require('node:fs');
const path = require('node:path');
const { catalog, practice } = require('../app/personal-coach-scenes.cjs');
const { createSession } = require('../app/personal-coach-assessment.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8').replace(/^\uFEFF/, '');
const set = { items: [], scenes: {} };
for (const entry of [...catalog, ...practice].filter(x => x.reviewed)) {
  const { item, scene } = JSON.parse(read(`scenarios/${entry.file}`));
  if (typeof scene.doc !== 'string') scene.doc = JSON.stringify(scene.doc);
  set.items.push(item);
  set.scenes[item.shareCode] = scene;
}
function evidence({ scene: { shareCode, sceneHash }, token }) {
  const doc = JSON.parse(set.scenes[shareCode].doc);
  return { shareCode, sceneHash, engine: 'web', source: 'workshop', watched: false,
    id: token, hits: 6, shots: 10, eligible: true, end: 'time',
    evidence: { map: doc.environment.map, scenario: doc.meta.id, scoring: doc.rules.scoring, weapon: 'vandal',
      actors: doc.actors.length, spawners: doc.spawners.length, durationSec: 60 },
    settings: { sensitivity: 0.4, crosshair: 'dot', resolution: '1920x1080', display: '1080p', stable: true } };
}
function player(initial = null) {
  const send = createSession();
  let raw = initial, view, clock = 1000;
  if (initial) {
    const saved = JSON.parse(initial);
    for (const group of ['assessments', 'rounds', 'plans', 'completions', 'matchReports']) {
      for (const row of saved[group] ?? []) clock = Math.max(clock, row.startedAt ?? row.createdAt ?? row.at ?? 0);
    }
  }
  function act(type, props = {}, source = set) {
    const result = send(source, raw, { type, id: view?.id, index: view?.progress, ...props }, ++clock);
    if (type !== 'read' && (type !== 'launch' || props.planId)) raw = result.raw;
    view = result.view;
    return result.launch || view;
  }
  function round(patch = {}) {
    const launch = act('launch');
    const input = evidence(launch);
    const result = resultFor(set, input, '1.6.2');
    return act('finish', { token: launch.token, result: { ...result, ...patch } });
  }
  function complete(fn = () => ({})) {
    while (view.state === 'active') round(fn(view.progress));
    return view;
  }
  act('read');
  return { act, round, complete, saved: () => JSON.parse(raw) };
}

module.exports = { player, read, set, evidence };
