const { isDeepStrictEqual: same } = require('node:util');
const model = require('./personal-coach-model.cjs');
const { practice, selectPractice, matchesPractice } = require('./personal-coach-scenes.cjs');

const check = (condition, message) => { if (!condition) throw new Error(message); };
const goals = {
  placement: '每次切换固定目标，确认准星落在目标上再开枪。',
  duel: '守住一个角度，确认敌人进入准星后再开枪。',
};
function recommendation(set, view) {
  if (view.state !== 'completed') return null;
  const findings = view.items.filter(item => item.diagnosis?.record);
  if (!findings.length) return { message: '这次没有足够的重复异常证据，暂不安排纠错训练。' };
  // Prefer consistent evidence, then a personal decline. Never compare percentages across maps.
  const priority = item => (item.diagnosis.record.confidence === 'medium' ? 2 : 0) +
    Number(item.diagnosis.record.ruleVersion.startsWith('baseline-drop:'));
  findings.sort((a, b) => priority(b) - priority(a));
  for (const item of findings) {
    const { scene } = selectPractice(set, item.ability);
    if (!scene) continue;
    const entry = practice.find(e => e.shareCode === scene.shareCode);
    return { scene, name: entry.name, goal: goals[item.ability], record: item.diagnosis.record };
  }
  return { message: '暂无匹配的已审核练习，请还原本地场景，或在工坊手动选择同类练习。' };
}

function summary(data, p) {
  if (p?.version !== 2) return null;
  const scene = data.scenes.find(s => s.id === p.sceneId);
  const entry = practice.find(e => e.shareCode === scene.shareCode);
  const history = data.completions.filter(c => c.planId === p.id);
  let slot = 0;
  const runs = [];
  for (const c of history) {
    if (c.state === 'interrupted') continue;
    slot++;
    if (c.state === 'skipped') continue;
    const r = data.rounds.find(x => x.id === c.roundId);
    const issue = r.shots === 0 ? '未开枪' : model.accuracy(r).value === null ? '枪数缺失' :
      !r.eligible || !r.snapshot?.stable || !matchesPractice(scene, r.snapshot) ? '训练条件不符' : null;
    runs.push({ slot, id: r.id, hits: r.hits, shots: r.shots, seconds: c.seconds, end: r.end, pace: c.pace,
      issue, value: issue ? null : model.accuracy(r).value,
      met: !issue && r.shots >= 10 && model.accuracy(r).value >= (c.pace === 'slow' ? 40 : 50) });
  }
  const skipped = history.filter(c => c.state === 'skipped').length;
  const index = slot;
  const interrupted = history.length - index;
  const advice = p.feedback === 'fatigued' ? '今天先休息，下次减量，不补练。' :
    p.feedback === 'rushed' ? '动作偏仓促，下次切换到减压，慢一点确认目标。' :
    skipped ? '跳过的轮次不算失败，下次按可用时间重新安排。' :
    p.feedback === 'steady' && runs.length >= 2 && runs.slice(-2).every(r => r.met) ?
      '连续两轮达标，且自评动作稳定。下次可用标准节奏，进步需另行复测。' :
      '先保持当前难度，连续两轮达标且动作稳定后再考虑恢复标准节奏。';
  return { ...p, advice, name: entry?.name, ability: scene.ability, runs, skipped, index, interrupted,
    plannedSec: 60 * p.rounds + 30 * (p.rounds - 1), closed: index === p.rounds,
    playedSec: runs.every(r => r.seconds !== null) ? runs.reduce((sum, r) => sum + r.seconds, 0) : null };
}

function apply(set, data, view, action, now) {
  const p = data.plans.at(-1);
  const active = summary(data, p);
  if (action.type === 'plan') {
    check(!active || active.closed, '请先完成或结束本次计划');
    const rec = recommendation(set, view);
    check(rec?.scene && action.id === view.id, rec?.message || '评估已变化，请重新打开');
    const { budgetMin, tired } = action;
    check(Number.isSafeInteger(budgetMin) && budgetMin > 0 && budgetMin <= 1440 && typeof tired === 'boolean', '请填写有效时间和状态');
    const rounds = Math.min(tired ? 2 : 4, Math.floor((budgetMin * 60 + 30) / 90));
    const known = data.scenes.find(s => s.id === rec.scene.id);
    check(!known || same(known, rec.scene), '本地场景版本不一致');
    if (!known) data.scenes.push(rec.scene);
    // Reports created before T-005 only have recomputed, not persisted, diagnoses.
    const diagnosis = data.diagnoses.find(d => d.id === rec.record.id);
    check(!diagnosis || same(diagnosis, rec.record), '诊断证据已变化，请复测');
    if (!diagnosis) data.diagnoses.push(rec.record);
    data.plans.push({ id: model.newId(), version: 2, diagnosisId: rec.record.id, goal: rec.goal,
      sceneId: rec.scene.id, budgetMin, rounds, createdAt: now, tired, pace: tired ? 'slow' : 'normal', feedback: null });
    return;
  }
  check(active && action.id === view.id && action.planId === p.id && action.index === active.index, '计划进度已变化');
  const diagnosis = data.diagnoses.find(d => d.id === p.diagnosisId);
  check(diagnosis.roundIds.some(id => data.rounds.some(r => r.id === id && r.assessmentId === view.id)), '本次评估已变化');
  if (action.type === 'feedback') {
    check(active.closed && active.runs.length && ['steady', 'rushed', 'fatigued'].includes(action.feedback), '请先结束本次训练');
    p.feedback = action.feedback;
    return;
  }
  check(!active.closed, '计划已结束');
  const event = state => ({ id: model.newId(), planId: p.id, roundId: null, at: now, state, pace: p.pace, seconds: null });
  if (action.type === 'pace') {
    p.pace = p.pace === 'normal' ? 'slow' : 'normal';
    return;
  }
  if (action.type === 'skip' || action.type === 'rest') {
    const count = action.type === 'rest' ? p.rounds - active.index : 1;
    for (let i = 0; i < count; i++) data.completions.push(event('skipped'));
    if (action.type === 'rest') p.feedback = 'fatigued';
    return;
  }
  const finding = view.items.find(item => item.ability === active.ability)?.diagnosis?.record;
  check(finding && finding.id === p.diagnosisId && same(finding, diagnosis),
    '诊断依据已变化，请结束计划后复测');
  const { scene } = selectPractice(set, active.ability);
  check(scene && same(scene, data.scenes.find(s => s.id === p.sceneId)), '练习场景已变化，请跳过本轮并重新安排');
  if (action.type === 'launch') {
    // Persist a non-credit attempt before leaving the lobby. Only its matching result may promote it.
    const attempt = event('interrupted');
    data.completions.push(attempt);
    return { token: attempt.id, id: view.id, planId: p.id, index: active.index, scene, phase: 'practice' };
  }
  check(action.type === 'finish', '未知训练操作');
  const attempt = data.completions.at(-1);
  check(attempt?.planId === p.id && attempt.id === action.token && attempt.state === 'interrupted', '本轮已经结束');
  check(now >= attempt.at, '系统时间早于本轮开始，请检查时间后重练');
  const e = action.result;
  check(e?.shareCode === scene.shareCode && e.sceneHash === scene.sceneHash && e.source === 'workshop' &&
    e.engine === 'web' && e.watched === false && ['time','died','cleared'].includes(e.end) &&
    typeof e.id === 'string' && e.id.trim(), '未收到匹配的练习结算');
  const id = `coach-run:${e.id}`;
  check(!data.rounds.some(r => r.id === id), '重复的练习结算');
  data.rounds.push({ id, source: 'web', createdAt: now, assessmentId: null, sceneId: scene.id, shareCode: scene.shareCode,
    phase: 'practice', snapshot: e.snapshot ?? null, end: e.end, hits: e.hits ?? null, shots: e.shots ?? null,
    eligible: !!(e.eligible === true && e.snapshot?.stable && matchesPractice(scene, e.snapshot)), reportedAccuracy: null });
  Object.assign(attempt, { state: 'completed', roundId: id, at: now, seconds: e.seconds ?? null });
}
module.exports = { apply, recommendation, summary };
