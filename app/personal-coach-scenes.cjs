// Only this local list can approve a baseline. A lobby card or imported flag cannot.
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const catalog = [
  {
    ability: 'placement', file: 'haven-c-long-attack-easy.json', version: 1,
    shareCode: '6973bd707a594514', sceneHash: 'e08d9d689f9c3a43', mapId: 'triad', type: 'aim',
    digest: '246a3ef23a143098eba9fdea7e86a00a8c95335fde459d3c0e53c7c7364fcfdc',
    difficulty: 'easy', author: 'uncs', goal: '固定点位定位命中率', targetProfile: 'haven-c-fixed-17',
    scoring: 'clicking', weapon: 'vandal', durationSec: 60, playerMovable: true,
    metric: 'accuracy', unit: '%', reviewed: true, limit: '只测按枪命中率，不推断停稳后首发。',
  },
  {
    ability: 'tracking', file: 'bot-tracking.json', version: 1,
    shareCode: 'b07c4a1e8d2f0612', sceneHash: null, mapId: null, type: 'basic',
    digest: '959226fc06ea4a4b818aabbba20285c7f8e29ee80da978e0555f44892c03c136',
    difficulty: 'standard', author: 'Tracking Room', goal: '持续跟随横移目标', targetProfile: 'single-strafer',
    scoring: 'tracking', weapon: 'vandal', durationSec: 60, playerMovable: false,
    metric: 'coverage', unit: '%', reviewed: false, limit: '无枪模式；缺少地图及场景哈希，模型尚不支持覆盖率和目标切换。',
  },
  {
    ability: 'duel', file: 'creator-sunset-lower-mid-hold-against-peekers.json', version: 1,
    shareCode: '05b7da6c9f364aac', sceneHash: '649e76d562137f64', mapId: 'juliett', type: 'hold',
    digest: '649e76d562137f64c78297b92a00372ee56866fd067db87f4e69759b530c0732',
    difficulty: 'hard', author: 'openVaim', goal: '守点对枪中的射击准确性', targetProfile: 'sunset-mid-peekers',
    scoring: 'clicking', weapon: 'vandal', durationSec: 60, playerMovable: true,
    metric: 'accuracy', unit: '%', reviewed: true, limit: '对枪情境下的命中率，不测见敌反应时间或胜率。',
  },
  {
    ability: 'preaim', file: 'ascent-a-main-attack-pre-aim-easy.json', version: 1,
    shareCode: '8bc169307d5a99cd', sceneHash: '02b6002f15c15fea', mapId: 'ascent', type: 'aim',
    digest: '30bf2d9ae36e5ed070fe5acb49060d1a0985f2f5454aa2cc8eb1cc26a4d390ee',
    difficulty: 'easy', author: 'uncs', goal: '首次可见时的准星头部角差', targetProfile: 'ascent-a-main-14',
    scoring: 'clicking', weapon: 'vandal', durationSec: 60, playerMovable: true,
    metric: 'totalDeg', unit: 'deg', reviewed: false, limit: '模型不保存相遇角差，地图与可见时序待标定。',
  },
  {
    ability: 'movement', file: null, version: 1, reviewed: false,
    goal: '移动与射击配合', metric: 'movementSpread', unit: 'deg',
    limit: '缺少隔离移动条件及逐枪状态的合格场景；散布不等于角色速度。',
  },
];
// Entries contain primitives only. Pin the reviewed document separately from the upstream sceneHash.
catalog.forEach(Object.freeze);
Object.freeze(catalog);

// Deliberately separate from the benchmark list, including for retests.
const practice = Object.freeze([
  {
    ability: "placement",
    file: "split-a-main-attack-pre-aim-easy.json",
    name: "Split — A Main attack",
    shareCode: "42892b6f8794298d",
    sceneHash: "77447180234b3e87",
    mapId: "bonsai",
    type: "aim",
    author: "uncs",
    digest: "30a011ad1575406950e541e02d00762d7c5b30aeafc0756e2456910c760189fc",
    difficulty: "easy",
    targetProfile: "bonsai-static-15",
  },
  {
    ability: "duel",
    file: "creator-sunset-drill-top-mid-holding.json",
    name: "Sunset · Top Mid",
    shareCode: "495941d35d9239d8",
    sceneHash: "73327dc49372c4b2",
    mapId: "juliett",
    type: "hold",
    author: "openVaim",
    digest: "73327dc49372c4b278a4704ff5086e9fa716e0b4438006a504dbd58ca71f9afc",
    difficulty: "hard",
    targetProfile: "sunset-top-peekers-10",
  },
].map(item => Object.freeze({ ...item, version: 1, reviewed: true, scoring: 'clicking',
  metric: 'accuracy', weapon: 'vandal', durationSec: 60 })));

function sceneRecord(entry) {
  const { shareCode, sceneHash, version, mapId, ability, difficulty } = entry;
  return { id: `coach:${shareCode}:v${version}`, shareCode, sceneHash, version, mapId, ability, difficulty, reviewed: true };
}

function approved(entry) {
  return entry?.reviewed === true && entry.metric === 'accuracy' && entry.scoring === 'clicking';
}

// Check persisted metadata against the local review, even after an import.
function matchesReview(scene, snapshot) {
  return matches(catalog.find(x => x.ability === scene?.ability), scene, snapshot);
}
function matchesPractice(scene, snapshot) {
  return matches(practice.find(x => x.ability === scene?.ability), scene, snapshot);
}
function matches(entry, scene, snapshot) {
  return approved(entry) && isDeepStrictEqual(scene, sceneRecord(entry)) &&
    (snapshot?.engine === 'web' || (snapshot?.engine === 'native' &&
      snapshot.rulesVersion?.startsWith('native-v1:') && snapshot.settingsVersion?.startsWith('native-v1:'))) &&
    snapshot.weapon === entry.weapon &&
    snapshot.durationSec === entry.durationSec && snapshot.targetProfile === entry.targetProfile;
}

// Input is the generated training-set, not a community catalog. Retests must provide
// the exact scene record selected for the initial assessment.
function selectBaseline(set, ability, phase, baseline) {
  const entry = catalog.find(x => x.ability === ability);
  if (!entry?.file) return { reason: 'no-scene' };
  if (!approved(entry)) return { reason: 'not-reviewed' };
  if (phase !== 'initial' && phase !== 'retest') return { reason: 'invalid-phase' };
  const record = sceneRecord(entry);
  if (phase === 'retest' && !isDeepStrictEqual(record, baseline)) return { reason: 'baseline-mismatch' };
  return selectReviewed(set, entry, record);
}
function selectPractice(set, ability) {
  const entry = practice.find(x => x.ability === ability);
  if (!approved(entry)) return { reason: 'no-practice' };
  return selectReviewed(set, entry, sceneRecord(entry));
}
function selectReviewed(set, entry, record) {
  const items = Array.isArray(set?.items) ? set.items.filter(i => i?.shareCode === entry.shareCode) : [];
  const source = set?.scenes?.[entry.shareCode];
  if (items.length !== 1 || !source) return { reason: 'missing-or-duplicate' };
  if (set.available && !set.available(entry.shareCode)) return { reason: 'local-conflict' };
  const [item] = items;
  if (item.mapId !== entry.mapId || item.type !== entry.type || item.status !== 1 ||
      item.sceneKey !== `set-${entry.shareCode}` || source.shareCode !== entry.shareCode ||
      source.authorNickname !== entry.author || source.sceneHash !== entry.sceneHash || typeof source.doc !== 'string' ||
      createHash('sha256').update(source.doc).digest('hex') !== entry.digest) {
    return { reason: 'scene-changed' };
  }
  return { scene: record, conditions: { engine: 'web', weapon: entry.weapon,
    durationSec: entry.durationSec, targetProfile: entry.targetProfile }, metric: entry.metric };
}

function matchingEngine(result) {
  if (result.engine === 'web') return !result.snapshot || result.snapshot.engine === 'web';
  return result.engine === 'native' && result.snapshot?.engine === 'native' &&
    result.snapshot.rulesVersion?.startsWith('native-v1:') && result.snapshot.settingsVersion?.startsWith('native-v1:');
}
module.exports = { catalog, selectBaseline, matchesReview, practice, selectPractice, matchesPractice, matchingEngine };
