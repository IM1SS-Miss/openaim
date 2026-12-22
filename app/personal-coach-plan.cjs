const { isDeepStrictEqual: same } = require('node:util');
const model = require('./personal-coach-model.cjs');
const { review } = require('./personal-coach-review.cjs');
const { practice, selectPractice, matchesPractice, matchingEngine } = require('./personal-coach-scenes.cjs');

const check = (condition, message) => { if (!condition) throw new Error(message); };
const goals = {
  placement: '每次切换固定目标，确认准星落在目标上再开枪。',
  duel: '守住一个角度，确认敌人进入准星后再开枪。',
};
function drill(scene, record) {
  const entry = practice.find(e => e.shareCode === scene.shareCode);
  return { scene, name: entry.name, goal: goals[scene.ability], record };
}

// An unfinished plan stays on its original drill, even if another one is now available.
function pendingDrill(set, data, view, active) {
  const finding = view.items.find(item => item.ability === active.ability)?.diagnosis?.record;
  const diagnosis = data.diagnoses.find(d => d.id === active.diagnosisId);
  if (!finding || !same(finding, diagnosis)) return { message: '诊断依据已变化，请结束计划后复测。' };
  const { scene } = selectPractice(set, active.ability);
  if (!scene || !same(scene, data.scenes.find(s => s.id === active.sceneId))) {
    return { message: '原练习场景不可用，请还原本地规则、检查同码副本，或跳过本轮。' };
  }
  return drill(scene, finding);
}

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
    return drill(scene, item.diagnosis.record);
  }
  return { message: '暂无匹配的已审核练习，请还原本地场景和规则，检查是否有同码副本。' };
}

function summary(data, p, lookup) {
  if (p?.version !== 2) return null;
  const scene = lookup ? lookup.scenes.get(p.sceneId) : data.scenes.find(s => s.id === p.sceneId);
  const entry = practice.find(e => e.shareCode === scene.shareCode);
  const history = lookup ? lookup.byPlan.get(p.id) ?? [] : data.completions.filter(c => c.planId === p.id);
  let slot = 0;
  const runs = [];
  for (const c of history) {
    if (c.state === 'interrupted') continue;
    slot++;
    if (c.state === 'skipped') continue;
    const r = lookup ? lookup.rounds.get(c.roundId) : data.rounds.find(x => x.id === c.roundId);
    const issue = r.shots === 0 ? '未开枪' : model.accuracy(r).value === null ? '枪数缺失' :
      !r.eligible || !r.snapshot?.stable || !matchesPractice(scene, r.snapshot) ? '训练条件不符' : null;
    runs.push({ slot, id: r.id, hits: r.hits, shots: r.shots, seconds: c.seconds, end: r.end, pace: c.pace,
      issue, value: issue ? null : model.accuracy(r).value, first: issue ? null : r.first, snapshot: r.snapshot,
      met: !issue && r.shots >= 10 && model.accuracy(r).value >= (c.pace === 'slow' ? 40 : 50) });
  }
  const skipped = history.filter(c => c.state === 'skipped').length;
  const index = slot;
  const interrupted = history.length - index;
  return { ...p, name: entry?.name, ability: scene.ability, runs, skipped, index, interrupted,
    firstReview: review(runs, scene.ability, null, true),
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
    check(action.sceneId === undefined || action.sceneId === rec.scene.id, '推荐场景已变化，请重新打开教练大厅');
    const { budgetMin, tired } = action;
    check(Number.isSafeInteger(budgetMin) && budgetMin > 0 && budgetMin <= 1440 && typeof tired === 'boolean', '请填写有效时间和状态');
    const adjustment = view.cycle?.adjustment;
    const rounds = Math.min(adjustment?.cap ?? 4, tired ? 2 : 4, Math.floor((budgetMin * 60 + 30) / 90));
    const known = data.scenes.find(s => s.id === rec.scene.id);
    check(!known || same(known, rec.scene), '本地场景版本不一致');
    if (!known) data.scenes.push(rec.scene);
    // Reports created before T-005 only have recomputed, not persisted, diagnoses.
    const diagnosis = data.diagnoses.find(d => d.id === rec.record.id);
    check(!diagnosis || same(diagnosis, rec.record), '诊断证据已变化，请复测');
    if (!diagnosis) data.diagnoses.push(rec.record);
    data.plans.push({ id: model.newId(), version: 2, diagnosisId: rec.record.id, goal: rec.goal,
      sceneId: rec.scene.id, budgetMin, rounds, createdAt: now, tired, pace: tired ? 'slow' : (adjustment?.pace ?? 'normal'), feedback: null });
    return;
  }
  check(active && action.id === view.id && action.planId === p.id && action.index === active.index, '计划进度已变化');
  const diagnosis = data.diagnoses.find(d => d.id === p.diagnosisId);
  check(diagnosis.roundIds.some(id => data.rounds.some(r => r.id === id && r.assessmentId === view.id)), '本次评估已变化');
  if (action.type === 'feedback') {
    check(active.closed && active.runs.length && ['steady', 'rushed', 'fatigued', 'bored', 'difficult'].includes(action.feedback), '请先结束本次训练');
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
  const { scene, message } = pendingDrill(set, data, view, active);
  check(scene, message);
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
    matchingEngine(e) && e.watched === false && ['time','died','cleared'].includes(e.end) &&
    typeof e.id === 'string' && e.id.trim(), '未收到匹配的练习结算');
  const id = `coach-run:${e.id}`;
  check(!data.rounds.some(r => r.id === id), '重复的练习结算');
  data.rounds.push({ id, source: e.engine, createdAt: now, assessmentId: null, sceneId: scene.id, shareCode: scene.shareCode,
    phase: 'practice', snapshot: e.snapshot ?? null, end: e.end, hits: e.hits ?? null, shots: e.shots ?? null,
    eligible: !!(e.eligible === true && e.snapshot?.stable && matchesPractice(scene, e.snapshot)), reportedAccuracy: null });
  Object.assign(attempt, { state: 'completed', roundId: id, at: now, seconds: e.seconds ?? null });
}
module.exports = { apply, recommendation, pendingDrill, summary };
