'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function shotEvidence(m, run) {
  const rows = m.shootingErrors;
  if (m.shotVersion !== 1 || !Array.isArray(rows) || rows.length !== m.shots || !rows.length) return {};
  const motion = { sampled: rows.length, still: 0, stillHits: 0, releases: 0, rolling: 0 };
  const first = { total: 0, moving: 0, hits: 0, movingHits: 0 };
  let hits = 0, last = 0;
  for (const row of rows) {
    if (!Number.isSafeInteger(row?.tick) || row.tick <= last || row.tick > run.inputs.length ||
        !Number.isFinite(row.speed) || row.speed < 0 || typeof row.first !== 'boolean' ||
        typeof row.hit !== 'boolean') return {};
    last = row.tick;
    const moving = row.speed > 0;
    if (row.hit) hits++;
    if (!moving) {
      motion.still++;
      if (row.hit) motion.stillHits++;
    }
    if (row.first) {
      const input = run.inputs[row.tick - 1];
      if (input?.[2] !== 0 || input?.[3] !== 0) return {};
      first.total++;
      if (moving) first.moving++;
      if (row.hit) first.hits++;
      if (moving && row.hit) first.movingHits++;
    }
  }
  motion.releases = first.total;
  motion.rolling = first.moving;
  return hits === m.hits ? { motion, first } : {};
}

// Read only the local recording associated with this host result. Input rows
// stay in the main process and never enter a coach backup or a renderer event.
function summarizeNative(run, message, ready, code) {
  const doc = run?.doc, stats = run?.result;
  if (message.watch || !ready || ready.drill !== code || message.drill !== code ||
      run?.version !== 1 || run.shareCode !== code || !doc?.meta?.id ||
      !doc.environment?.map || ready.map !== doc.environment.map ||
      !Array.isArray(doc.actors) || !Array.isArray(doc.spawners) ||
      !Array.isArray(run.inputs) || !Array.isArray(run.events) ||
      !stats || stats.ticks !== run.inputs.length || !Number.isSafeInteger(stats.shots) ||
      !Number.isSafeInteger(stats.hits) || stats.hits < 0 || stats.hits > stats.shots ||
      stats.shots !== message.shots || stats.hits !== message.hits ||
      stats.endReason !== message.endReason || stats.time !== message.time ||
      !Number.isFinite(stats.time) || stats.time < 0 ||
      !doc.rules?.weapon || doc.rules.duration !== message.configuredDuration) return null;
  const start = run.launch?.start || doc.rules.weapon;
  const changed = run.events.some(e => ['equip', 'buy'].includes(e.kind) && e.weapon !== start);
  // Ability inputs can temporarily replace the held gun without an equip event.
  const uncertain = run.inputs.some(row => !Number.isInteger(row?.[4]) || (row[4] & (1024 | 4096 | 8192 | 16384)));
  const valid = !message.unranked && !changed && !uncertain && run.events.length === 0 &&
    Array.isArray(ready.settingsInvalid) && !ready.settingsInvalid.length;
  return {
    hits: stats.hits, shots: stats.shots, seconds: stats.time,
    end: message.playerDied ? 'died' : stats.endReason, eligible: valid,
    evidence: { ...shotEvidence(message, run), map: doc.environment.map, scenario: doc.meta.id, scoring: doc.rules.scoring,
      actors: doc.actors.length, spawners: doc.spawners.length, durationSec: doc.rules.duration,
      weapon: changed ? 'mixed' : start, nativeRules: JSON.stringify([run.rules, run.ruleset, run.rank, run.agent]) },
  };
}

function createNativeCoach(dir, exe) {
  let pending, build;
  return {
    load(token, code, stretch = false) {
      pending = token && /^[a-f0-9]{16}$/i.test(code) ? { token, code, stretch } : null;
    },
    event(m) {
      if (!pending) return;
      if (m.type === 'ready') pending.ready = { drill: m.drill, map: m.map, settingsInvalid: m.settingsInvalid, profile: m.inputProfile };
      if (m.type === 'error' || m.type === 'closed') pending = null;
      if (m.type !== 'result' || !pending || pending.done) return;
      pending.done = true;
      const { code, ready } = pending;
      try {
        if (m.watch || !m.runFile || path.resolve(path.dirname(m.runFile)) !== path.resolve(dir) ||
            !new RegExp('^run-' + code + '-[0-9]+\\.json$', 'i').test(path.basename(m.runFile)) ||
            fs.statSync(m.runFile).size > 8 * 1024 * 1024) return;
        const summary = summarizeNative(JSON.parse(fs.readFileSync(m.runFile, 'utf8')), m, ready, code);
        if (!summary) return;
        build ??= createHash('sha256').update(fs.readFileSync(exe)).digest('hex').slice(0, 16);
        summary.evidence.nativeBuild = build;
        if (pending.stretch) {
          const p = ready.profile;
          if (p?.requested?.[0] !== 2090 || p.requested[1] !== 1440 ||
              p.aspectMethod !== 'fill' || p.scaling !== 'stretch' ||
              !Number.isFinite(p.cameraAspect) || Math.abs(p.cameraAspect - 2090 / 1440) > 1e-6 ||
              !Array.isArray(p.client) || p.client.length !== 2 ||
              !p.client.every(n => Number.isSafeInteger(n) && n > 0)) {
            pending.profileMismatch = true;
            return;
          }
          summary.evidence.nativeRules += ':stretch-2090x1440:' + p.client.join('x');
          summary.stretchProfile = p;
        }
        pending.summary = summary;
      } catch { /* A missing or malformed recording cannot certify a coach round. */ }
    },
    verify(token, result) {
      if (pending?.profileMismatch && pending.token === token)
        throw new Error('本轮未确认 2090×1440 真拉伸，请使用源码版真拉伸入口重新开始');
      const s = pending?.summary;
      if (!s || pending.token !== token || pending.code !== result.shareCode ||
          result.watched !== false || result.end !== s.end || result.shots !== s.shots ||
          result.hits !== s.hits || result.seconds !== s.seconds)
        throw new Error('未能核对本轮原生录像与结算，请重练本轮');
      pending = null;
      const { stretchProfile, ...verified } = s;
      const settings = stretchProfile && result.settings ? { ...result.settings,
        resolution: '2090×1440 真拉伸 → ' + stretchProfile.client.join('×'),
        stable: result.settings.stable === true && result.settings.sensitivity === stretchProfile.sensitivity,
      } : result.settings;
      return { ...result, ...verified, settings, eligible: result.eligible === true && s.eligible };
    },
  };
}
module.exports = { createNativeCoach, summarizeNative };
