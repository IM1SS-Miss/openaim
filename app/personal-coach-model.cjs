// Offline v1 data contract. No renderer, storage or network access on import.
const { isDeepStrictEqual: equal } = require('node:util');
const { randomUUID } = require('node:crypto');
const KEY = 'personal-coach-v1';
const text = x => typeof x === 'string' && x.trim().length > 0;
const count = x => Number.isSafeInteger(x) && x >= 0;
const positive = x => count(x) && x > 0;
const oneOf = (...values) => x => values.includes(x);
const nullable = check => x => x === null || check(x);
const ability = oneOf('placement', 'tracking', 'duel', 'preaim', 'movement');
function requireValid(ok, field) {
  if (!ok) throw new TypeError(`Invalid coach data: ${field}`);
}
function fields(obj, spec) {
  requireValid(obj && typeof obj === 'object' && !Array.isArray(obj), 'object');
  for (const [key, check] of Object.entries(spec)) {
    requireValid(Object.hasOwn(obj, key) && check(obj[key]), key);
  }
  requireValid(Object.keys(obj).length === Object.keys(spec).length, 'unexpected field');
}

// The original percentage is display-only. A rounded percentage cannot recover hit counts.
function legacyRound(row) {
  requireValid(row && typeof row === 'object' && text(row.id) && text(row.shareCode) && !('deletedAt' in row), 'legacy');
  return {
    id: `legacy:${row.id}`, source: 'legacy', createdAt: count(row.createdAt) ? row.createdAt : null,
    assessmentId: null, sceneId: null, shareCode: row.shareCode, snapshot: null,
    phase: 'history', end: null, eligible: null, hits: null, shots: count(row.shots) ? row.shots : null,
    reportedAccuracy: Number.isFinite(row.accuracy) && row.accuracy >= 0 && row.accuracy <= 100 ? row.accuracy : null,
  };
}
function accuracy(round) {
  const { hits, shots } = round;
  const metric = { key: 'accuracy', version: 1, unit: '%', hits, shots, value: null };
  if (round.source === 'legacy') return { ...metric, status: 'missing_legacy' };
  requireValid(nullable(count)(hits) && nullable(count)(shots) &&
    (hits === null || shots === null || hits <= shots), 'shot counts');
  if (hits === null || shots === null) return { ...metric, status: 'missing_counts' };
  if (shots === 0) return { ...metric, status: 'insufficient_sample' };
  return { ...metric, status: 'observed', value: hits / shots * 100 };
}

const conditions = {
  engine: oneOf('web', 'native'), build: text, weapon: text, rulesVersion: text,
  targetProfile: text, durationSec: n => Number.isFinite(n) && n > 0, sensitivity: n => Number.isFinite(n) && n > 0,
  resolution: text, crosshair: text, settingsVersion: text, stable: oneOf(true, false),
};
function validate(data) {
  const groups = ['scenes', 'assessments', 'rounds', 'diagnoses', 'plans', 'completions'];
  // Earlier v1 backups have no player reports. Only extend the document on first entry.
  if (data && Object.hasOwn(data, 'matchReports')) groups.push('matchReports');
  fields(data, { schemaVersion: oneOf(1), ...Object.fromEntries(groups.map(k => [k, Array.isArray])) });
  const byId = {};
  for (const group of groups) {
    byId[group] = new Map();
    for (const row of data[group]) {
      requireValid(text(row?.id) && !byId[group].has(row.id), `${group} id`);
      byId[group].set(row.id, row);
    }
  }
  const ref = group => id => byId[group].has(id);
  for (const scene of data.scenes) {
    fields(scene, { id: text, shareCode: text, sceneHash: text, version: positive, mapId: text,
      ability, difficulty: text, reviewed: oneOf(true, false) });
  }
  for (const a of data.assessments) {
    fields(a, { id: text, protocolVersion: positive, startedAt: count,
      state: oneOf('active', 'paused', 'completed', 'aborted'), baselineId: nullable(ref('assessments')) });
    if (a.baselineId !== null) {
      const base = byId.assessments.get(a.baselineId);
      requireValid(base.baselineId === null && base.state === 'completed' && base.startedAt < a.startedAt, 'baseline');
    }
  }
  const completedScores = new Set();
  for (const r of data.rounds) {
    fields(r, { id: text, source: oneOf('web', 'native', 'legacy'), createdAt: nullable(count),
      assessmentId: nullable(ref('assessments')), sceneId: nullable(ref('scenes')), shareCode: text,
      phase: oneOf('scored', 'practice', 'warmup', 'history'), snapshot: nullable(s => {
        fields(s, conditions);
        return s.engine === r.source;
      }), end: nullable(oneOf('cleared', 'time', 'died')), eligible: nullable(oneOf(true, false)),
      hits: nullable(count), shots: nullable(count), reportedAccuracy: nullable(x => Number.isFinite(x) && x >= 0 && x <= 100),
      ...(Object.hasOwn(r, 'first') ? { first: f => {
        fields(f, { version: oneOf(1), total: count, moving: count, hits: count, movingHits: count });
        return (r.source === 'web' || (r.source === 'native' && r.snapshot?.rulesVersion.startsWith('native-v1:'))) &&
          ['scored', 'practice'].includes(r.phase) && r.end && r.eligible === true &&
          r.snapshot?.stable && positive(r.shots) && count(r.hits) && f.total <= r.shots &&
          f.hits <= r.hits && f.total - f.hits <= r.shots - r.hits &&
          f.moving <= f.total && f.movingHits <= f.moving && f.movingHits <= f.hits &&
          f.hits - f.movingHits <= f.total - f.moving;
      } } : {}) });
    if (r.source === 'legacy') {
      requireValid(r.phase === 'history' && [r.assessmentId, r.sceneId, r.snapshot, r.hits, r.eligible, r.end].every(x => x === null), 'legacy evidence');
    } else {
      requireValid(r.phase !== 'history' && r.createdAt !== null && r.reportedAccuracy === null &&
        byId.scenes.get(r.sceneId)?.shareCode === r.shareCode, 'round scene');
      requireValid(r.phase !== 'scored' || r.assessmentId !== null, 'assessment');
      if (r.assessmentId !== null) requireValid(r.createdAt >= byId.assessments.get(r.assessmentId).startedAt, 'round time');
    }
    accuracy(r);
    if (r.phase === 'scored' && byId.assessments.get(r.assessmentId).state === 'completed') {
      requireValid(r.end !== null, 'unfinished assessment');
      completedScores.add(r.assessmentId);
    }
  }
  for (const a of data.assessments) {
    if (a.state === 'completed') {
      requireValid(completedScores.has(a.id), 'unfinished assessment');
    }
  }
  for (const d of data.diagnoses) {
    fields(d, { id: text, ruleVersion: text, metric: oneOf('accuracy'), confidence: oneOf('low', 'medium', 'high'),
      observation: text, explanation: text, verify: text, roundIds: ids => Array.isArray(ids) && ids.length > 0 &&
        new Set(ids).size === ids.length && ids.every(ref('rounds')) });
    const key = trendKey(data, d.roundIds[0], byId);
    requireValid(key && d.roundIds.every(id => equal(key, trendKey(data, id, byId))), 'diagnosis evidence');
    requireValid(d.roundIds.length > 1 || d.confidence === 'low', 'single round confidence');
  }
  for (const p of data.plans) {
    fields(p, { id: text, version: positive, diagnosisId: ref('diagnoses'), budgetMin: positive,
      goal: text, sceneId: ref('scenes'), rounds: positive,
      ...(p.version === 2 ? { createdAt: count, pace: oneOf('slow', 'normal'), tired: oneOf(true, false),
        feedback: nullable(oneOf('steady', 'rushed', 'fatigued', 'bored', 'difficult')) } : {}) });
    if (p.version === 2) {
      requireValid(p.budgetMin <= 1440 && p.rounds <= (p.tired ? 2 : 4) && p.rounds * 60 + (p.rounds - 1) * 30 <= p.budgetMin * 60, 'plan budget');
      const target = byId.scenes.get(p.sceneId).ability;
      const evidence = byId.diagnoses.get(p.diagnosisId).roundIds;
      requireValid(evidence.every(id => byId.scenes.get(byId.rounds.get(id).sceneId).ability === target), 'plan goal');
      requireValid(evidence.every(id => byId.rounds.get(id).createdAt <= p.createdAt), 'plan before evidence');
    }
    requireValid(byId.scenes.get(p.sceneId).reviewed, 'plan scene');
  }
  const used = new Set();
  const completed = new Map();
  for (const c of data.completions) {
    fields(c, { id: text, planId: ref('plans'), roundId: nullable(ref('rounds')),
      state: oneOf('completed', 'skipped', 'interrupted'), at: count,
      ...(byId.plans.get(c.planId)?.version === 2 ? { pace: oneOf('slow', 'normal'),
        seconds: nullable(n => Number.isFinite(n) && n >= 0) } : {}) });
    const plan = byId.plans.get(c.planId);
    if (plan.version === 2) {
      const done = completed.get(c.planId) ?? 0;
      requireValid(c.at >= plan.createdAt, 'attempt before plan');
      requireValid(done < plan.rounds, 'plan closed');
      if (c.state === 'skipped') completed.set(c.planId, done + 1);
      if (c.state !== 'completed') requireValid(c.seconds === null, 'unplayed duration');
    }
    const r = byId.rounds.get(c.roundId);
    if (r) {
      requireValid(!used.has(r.id) && r.sceneId === byId.plans.get(c.planId).sceneId &&
        r.phase === 'practice' && r.assessmentId === null && c.at >= r.createdAt &&
        (plan.version !== 2 || r.createdAt >= plan.createdAt), 'completion round');
      used.add(r.id);
    }
    if (c.state === 'completed') {
      requireValid(r && r.end !== null, 'completion state');
      const total = (completed.get(c.planId) ?? 0) + 1;
      requireValid(total <= byId.plans.get(c.planId).rounds, 'plan round limit');
      completed.set(c.planId, total);
    } else {
      requireValid(!r || (c.state === 'interrupted' && r.end === null), 'completion state');
    }
  }
  for (const plan of data.plans) {
    if (plan.version === 2 && plan.feedback) requireValid(completed.get(plan.id) === plan.rounds, 'early feedback');
  }
  for (const m of data.matchReports ?? []) {
    fields(m, { id: text, version: oneOf(1), assessmentId: ref('assessments'), createdAt: count,
      goal: oneOf('headLine', 'stop', 'angle'), opportunities: count, successes: count,
      difficulty: oneOf('easy', 'medium', 'hard') });
    const a = byId.assessments.get(m.assessmentId);
    requireValid(a.state === 'completed' && a.startedAt <= m.createdAt && m.successes <= m.opportunities, 'match report');
  }
  return data;
}

// Use validated snapshots, never a persisted trendEligible flag.
function trendKey(data, id, index) {
  const r = index ? index.rounds.get(id) : data.rounds.find(x => x.id === id);
  if (!r || r.phase !== 'scored' || !['web', 'native'].includes(r.source) || r.eligible !== true || !r.end ||
      !r.snapshot?.stable || accuracy(r).status !== 'observed') return null;
  const scene = index ? index.scenes.get(r.sceneId) : data.scenes.find(x => x.id === r.sceneId);
  const a = index ? index.assessments.get(r.assessmentId) : data.assessments.find(x => x.id === r.assessmentId);
  if (!scene?.reviewed || a?.state !== 'completed') return null;
  return { baseline: a.baselineId ?? a.id, protocol: a.protocolVersion, scene, snapshot: r.snapshot,
    metric: 'accuracy', version: 1 };
}
function comparable(data, left, right, index) {
  const key = trendKey(data, left, index);
  return key !== null && equal(key, trendKey(data, right, index));
}

// Build after the last mutation. Never share indexes between player sessions,
// reads, or restored backups, even when their row IDs happen to coincide.
function historyIndex(data) {
  const keyed = rows => new Map(rows.map(row => [row.id, row]));
  const group = (rows, key) => {
    const groups = new Map();
    for (const row of rows) {
      const id = row[key];
      if (id === null) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    return groups;
  };
  return {
    rounds: keyed(data.rounds), scenes: keyed(data.scenes), assessments: keyed(data.assessments),
    byAssessment: group(data.rounds, 'assessmentId'), byPlan: group(data.completions, 'planId'),
  };
}
function empty() {
  return { schemaVersion: 1, scenes: [], assessments: [], rounds: [], diagnoses: [], plans: [], completions: [] };
}
function exportData(data) {
  validate(data);
  return JSON.stringify(data);
}
function read(storage) {
  const raw = storage.getItem(KEY);
  return raw === null ? empty() : validate(JSON.parse(raw));
}
function save(storage, data) {
  storage.setItem(KEY, exportData(data));
}
function restore(storage, raw) {
  const data = JSON.parse(raw);
  save(storage, data);
  return data;
}
function clear(storage) { storage.removeItem(KEY); }
module.exports = { empty, newId: randomUUID, legacyRound, accuracy, trendKey, comparable, historyIndex, validate, exportData, read, save, restore, clear };
