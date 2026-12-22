'use strict';
const { performance } = require('node:perf_hooks');
const { player, set, evidence } = require('./personal-coach-fixture.cjs');
const { resultFor } = require('../app/personal-coach-bridge.cjs');
const { createSession, inspectBackup } = require('../app/personal-coach-assessment.cjs');

// Build a full cycle once, then copy its checked shapes into independent
// assessments. No player profile, random IDs or wall clock in the workload.
function history(size) {
  const p = player();
  p.act('start');
  p.complete(i => ({ hits: i < 4 ? 3 : 8 }));
  const { plan } = p.act('plan', { budgetMin: 1, tired: false });
  const launch = p.act('launch', { planId: plan.id, index: 0 });
  const result = resultFor(set, { ...evidence(launch), seconds: 38 }, '1.6.2');
  p.act('finish', { token: launch.token, planId: plan.id, index: 0, result });
  const seed = p.saved();
  const data = { ...seed, assessments: [], rounds: [], plans: [], diagnoses: [], completions: [] };
  for (let i = 0; i < size; i++) {
    const id = 'assessment-' + i;
    const start = 1000000 * (i + 1);
    data.assessments.push({ ...seed.assessments[0], id, startedAt: start, baselineId: i ? 'assessment-0' : null });
    const rounds = seed.rounds.map((r, j) => ({
      ...r, id: id + '/round-' + j, createdAt: start + j + 1, assessmentId: r.assessmentId ? id : null,
      ...(r.phase === 'warmup' ? {} : { first: { version: 1, total: 4, moving: 3, hits: 2, movingHits: 1 } }),
    }));
    data.rounds.push(...rounds);
    const d = seed.diagnoses[0];
    const diagnosisId = id + ':placement:' + d.ruleVersion;
    data.diagnoses.push({ ...d, id: diagnosisId, roundIds: rounds.slice(1, 4).map(r => r.id) });
    const planId = id + '/plan';
    data.plans.push({ ...seed.plans[0], id: planId, createdAt: start + 8, diagnosisId });
    data.completions.push({ ...seed.completions[0], id: id + '/done', at: start + 9, planId, roundId: rounds.at(-1).id });
  }
  return JSON.stringify(data);
}

function measure(fn) {
  for (let i = 0; i < 2; i++) fn();
  const ms = [];
  for (let i = 0; i < 7; i++) {
    const t = performance.now();
    fn();
    ms.push(performance.now() - t);
  }
  return +ms.sort((a,b) => a-b)[3].toFixed(2);
}

if (require.main === module) {
  for (const assessments of [20, 150, 400]) {
    const raw = history(assessments);
    const read = () => createSession()(set, raw, { type: 'read' }, 500000000);
    const inspect = () => inspectBackup(set, raw, 500000000);
    const output = read();
    const checksum = require('node:crypto').createHash('sha256').update(JSON.stringify(output)).digest('hex');
    console.log(JSON.stringify({ assessments, bytes: Buffer.byteLength(raw), points: output.view.cycle.points.length,
      checksum, readMs: measure(read), inspectMs: measure(inspect) }));
  }
}
module.exports = { history };
