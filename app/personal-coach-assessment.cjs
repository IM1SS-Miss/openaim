// Pure transitions: renderer commits the returned document in one localStorage write.
const model = require('./personal-coach-model.cjs');
const { catalog, selectBaseline, matchesReview, matchingEngine } = require('./personal-coach-scenes.cjs');
const { isDeepStrictEqual: same } = require('node:util');
const { diagnose } = require('./personal-coach-diagnosis.cjs');
const plan = require('./personal-coach-plan.cjs');
const cycle = require('./personal-coach-cycle.cjs');
const { review } = require('./personal-coach-review.cjs');
const protocol = 1;
const sequence = ['placement', 'duel'].flatMap(ability =>
  ['warmup', 'scored', 'scored', 'scored'].map(phase => ({ ability, phase })));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const text = value => typeof value === 'string' && value.trim().length > 0;

function reason(data, r) {
  const scene = data.scenes.find(s => s.id === r.sceneId);
  if (!r.end) return '未完成';
  if (r.shots === 0) return '未开枪';
  if (model.accuracy(r).status !== 'observed') return '缺少命中或枪数';
  if (!r.snapshot) return '测试条件缺失';
  if (r.snapshot.weapon !== 'vandal') return '武器不同，请全程使用 Vandal';
  if (!matchesReview(scene, r.snapshot)) return '场景版本、时长、目标或引擎变化';
  if (!r.snapshot.stable || !r.eligible) return '设置变化、暂停计时或辅助开启';
  return null;
}
function checkSequence(data, a, rows) {
  check(rows.every((r, i) => r.end && ['web', 'native'].includes(r.source) && sequence[i]?.phase === r.phase &&
    sequence[i].ability === data.scenes.find(s => s.id === r.sceneId)?.ability) &&
    (a.state === 'completed' ? rows.length === sequence.length : rows.length < sequence.length),
    '回合不完整或顺序异常，请重新初测');
}

function report(data, a, history) {
  // A historical trend point only consumes scores and comparability. Do not
  // rebuild diagnoses, practice advice or the same baseline for every retest.
  if (history?.reports.has(a.id)) return history.reports.get(a.id);
  const rows = history ? history.byAssessment.get(a.id) ?? [] : data.rounds.filter(r => r.assessmentId === a?.id);
  const baseline = history ? history.assessments.get(a.baselineId) : data.assessments.find(b => b.id === a?.baselineId);
  const reference = baseline && report(data, baseline, history);
  const items = catalog.map(entry => {
    const list = rows.filter(r => data.scenes.find(s => s.id === r.sceneId)?.ability === entry.ability && r.phase === 'scored');
    const runs = list.map((r, i) => {
      const issue = reason(data, r);
      return { id: r.id, hits: r.hits, shots: r.shots, value: issue ? null : model.accuracy(r).value,
        snapshot: r.snapshot, issue, end: r.end, slot: i + 1, first: issue ? null : r.first };
    });
    const valid = list.filter((_, i) => !runs[i].issue);
    const first = valid[0];
    let issue = null;
    if (a && a.protocolVersion !== protocol) issue = '协议版本变化';
    else if (list.some(r => r.snapshot && r.snapshot.weapon === entry.weapon && r.snapshot.durationSec === entry.durationSec &&
      !matchesReview(data.scenes.find(s => s.id === r.sceneId), r.snapshot))) issue = '场景版本或目标变化';
    else if (valid.some(r => r.sceneId !== first.sceneId || !same(first.snapshot, r.snapshot))) issue = '条件变化，分轮展示';
    const values = issue ? [] : valid.map(r => model.accuracy(r).value).sort((x,y) => x-y);
    const n = values.length;
    const median = n ? (values[Math.floor(n/2)] + values[Math.floor((n-1)/2)]) / 2 : null;
    let delta = null;
    let initial = null;
    if (baseline && a.state === 'completed' && !issue && n === 3) {
      const prior = reference.items.find(x => x.ability === entry.ability);
      const baseRun = prior.runs[0];
      if (prior.issue || prior.valid !== 3) issue = prior.issue || '初测样本不足';
      else if (!model.comparable(data, baseRun.id, first.id, history)) issue = '初测与复测条件不同';
      else { initial = prior.median; delta = median - initial; }
    }
    return { ability: entry.ability, goal: entry.goal, limit: entry.limit, reviewed: entry.reviewed,
      version: entry.version, conditions: entry.reviewed ? { weapon: entry.weapon, durationSec: entry.durationSec } : null,
      diagnosis: history ? null : diagnose(data, a, entry, issue),
      firstReview: !history && entry.reviewed && a?.state === 'completed' ? review(runs, entry.ability, issue) : null,
      runs, valid: n, median, initial, delta, issue, range: n ? [values[0], values.at(-1)] : null };
  });
  if (history) {
    const point = { id: a.id, startedAt: a.startedAt, items };
    if (!a.baselineId) history.reports.set(a.id, point);
    return point;
  }
  const last = rows.at(-1);
  return { last: last && { phase: last.phase, issue: reason(data, last), hits: last.hits, shots: last.shots },
    baselineDate: baseline?.startedAt, id: a?.id, state: a?.state ?? 'idle', version: a?.protocolVersion ?? protocol,
    startedAt: a?.startedAt, baselineId: a?.baselineId, progress: rows.length, total: sequence.length,
    hasBaseline: reference ? reference.hasBaseline : a?.state === 'completed' && items.some(i => i.reviewed && i.valid > 0),
    next: sequence[rows.length] ?? null, items };
}

function withCycle(set, data, a, view, now, index) {
  const training = view.plan && !view.plan.closed;
  view.recommendation = training ? plan.pendingDrill(set, data, view, view.plan) : plan.recommendation(set, view);
  if (a?.state === 'completed') {
    const history = { ...(index ?? model.historyIndex(data)), reports: new Map() };
    view.cycle = cycle.review(data, view, now, prior => report(data, prior, history), history);
  }
  if (view.plan?.closed && view.cycle) view.plan.advice = view.cycle.adjustment.reason;
  view.lobby = lobby(view);
  return view;
}

function lobby(view) {
  const { state, plan, recommendation, cycle, hasBaseline } = view;
  if (state === 'active' || state === 'paused') return { step: state, canRetest: false };
  if (plan && !plan.closed) return { step: recommendation.scene ? 'practice' : 'blocked', canRetest: false };
  if (!hasBaseline) return { step: 'initial', canRetest: false };
  if (state === 'aborted' || cycle.due || !recommendation.scene) return { step: 'retest', canRetest: true };
  return { step: 'plan', canRetest: true };
}

function transition(set, raw, action, now = Date.now()) {
  const data = raw === null ? model.empty() : model.validate(JSON.parse(raw));
  return applyAction(set, data, action, now);
}

function applyAction(set, data, action, now, index) {
  let a = data.assessments.at(-1);
  const rows = () => data.rounds.filter(r => r.assessmentId === a.id);
  if (a?.protocolVersion === protocol) checkSequence(data, a, rows());
  const baseline = data.assessments.find(b => b.id === a?.baselineId);
  if (baseline?.protocolVersion === protocol) {
    checkSequence(data, baseline, data.rounds.filter(r => r.assessmentId === baseline.id));
  }
  const available = () => !a || ['completed','aborted'].includes(a.state);
  let launch;
  const latest = plan.summary(data, data.plans.at(-1));
  if (action.type === 'start') check(!latest || latest.closed, '请先完成或跳过剩余练习');
  if (action.type === 'match') {
    check(a?.state === 'completed' && a.id === action.id && (!latest || latest.closed), '请在训练结束后重新打开报告');
    cycle.record(data, a, action, now);
  } else if (['plan', 'skip', 'pace', 'rest', 'feedback'].includes(action.type) ||
      (action.planId && ['launch', 'finish'].includes(action.type))) {
    check(a?.state === 'completed', '请先完成评估');
    const currentView = report(data, a);
    if (action.type === 'plan') withCycle(set, data, a, currentView, now);
    launch = plan.apply(set, data, currentView, action, now);
  } else switch (action.type) {
    case 'read': break;
    case 'start': {
      check(available(), '请先完成或结束当前评估');
      const base = action.retest && data.assessments.find(x => x.id === (a?.baselineId ?? a?.id));
      if (action.retest) {
        check(base?.state === 'completed' && base.protocolVersion === protocol && base.startedAt < now, '初测版本不匹配，请重新初测');
        check(report(data, base).hasBaseline, '初测没有有效计分轮，请重新初测');
      }
      a = { id: model.newId(), protocolVersion: protocol, startedAt: now, state: 'active', baselineId: base?.id ?? null };
      data.assessments.push(a);
      break;
    }
    case 'pause': case 'resume': case 'abort': {
      check(!available() && a.id === action.id, '评估已改变，请重新打开');
      if (action.type !== 'abort') check(a.state === (action.type === 'pause' ? 'active' : 'paused'), '评估状态已变化');
      if (action.type === 'resume') check(a.protocolVersion === protocol, '协议已更新，请结束旧评估后重新初测');
      a.state = { pause:'paused', resume:'active', abort:'aborted' }[action.type];
      break;
    }
    case 'launch': case 'finish': {
      check(a?.state === 'active' && a.id === action.id && a.protocolVersion === protocol, '评估已暂停或版本已变化');
      const index = rows().length;
      const step = sequence[index];
      check(step && index === action.index, '回合已结算或顺序不符');
      const base = a.baselineId && data.rounds.find(r => r.assessmentId === a.baselineId &&
        data.scenes.some(s => s.id === r.sceneId && s.ability === step.ability));
      const selected = selectBaseline(set, step.ability, a.baselineId ? 'retest' : 'initial', data.scenes.find(s => s.id === base?.sceneId));
      check(selected.scene, '场景版本或审核状态变化，请重新初测');
      const { scene, conditions } = selected;
      const known = data.scenes.find(s => s.id === scene.id);
      check(!known || same(known, scene), '本地场景版本不一致');
      if (action.type === 'launch') {
        launch = { token: model.newId(), scene, conditions: { ...conditions, engine: action.engine === 'native' ? 'native' : 'web' },
          index, id: a.id, phase: step.phase };
        break;
      }
      const e = action.result;
      check(e && e.shareCode === scene.shareCode && e.sceneHash === scene.sceneHash && e.source === 'workshop' &&
        matchingEngine(e) && e.watched === false && ['time','died','cleared'].includes(e.end) && text(e.id), '未收到对应引擎的训练结算，请重练本轮');
      const id = `coach-run:${e.id}`;
      check(!data.rounds.some(r => r.id === id), '重复的回合结果');
      const snap = e.snapshot ?? null;
      const eligible = !!(e.eligible === true && snap?.stable && matchesReview(scene, snap));
      if (!known) data.scenes.push(scene);
      data.rounds.push({ id, source: e.engine, createdAt: now, assessmentId: a.id, sceneId: scene.id,
        shareCode: scene.shareCode, phase: step.phase, snapshot: snap, end: e.end, eligible,
        hits: e.hits ?? null, shots: e.shots ?? null, reportedAccuracy: null });
      if (rows().length === sequence.length) a.state = 'completed';
      break;
    }
    default: throw new Error('未知评估操作');
  }
  if (action.type === 'finish') {
    const round = data.rounds.at(-1);
    if (round.eligible && round.phase !== 'warmup' && action.result.first) round.first = action.result.first;
  }
  const view = report(data, a);
  if (action.type === 'finish' && data.rounds.at(-1)?.eligible && action.result.motion) {
    view.motion = action.result.motion;
  }
  // Save evidence links in the same write as the final round. Old reports are
  // recomputed on read without modifying history or trusting imported text.
  if (action.type === 'finish' && !action.planId && a.state === 'completed') {
    for (const item of view.items) {
      if (item.diagnosis?.record) data.diagnoses.push(item.diagnosis.record);
    }
  }
  const current = plan.summary(data, data.plans.at(-1));
  if (current && (!current.closed || view.items.some(item => item.diagnosis?.record?.id === current.diagnosisId))) view.plan = current;
  withCycle(set, data, a, view, now, index);
  // Reads operate on a validated document. Writes must still verify all new links.
  return { raw: action.type === 'read' ? JSON.stringify(data) : model.exportData(data), view, launch };
}
// Validate the entire assessment history, not just the report that happens to be open.
function inspectBackup(set, raw, now) {
  try {
    check(typeof raw === 'string' && raw.length > 0, 'empty');
    const data = model.validate(JSON.parse(raw));
    const index = model.historyIndex(data);
    for (const a of data.assessments) {
      if (a.protocolVersion === protocol) checkSequence(data, a, index.byAssessment.get(a.id) ?? []);
      if (a.state === 'active' || a.state === 'paused') check(a === data.assessments.at(-1), 'unfinished');
    }
    const output = applyAction(set, data, { type: 'read' }, now ?? Date.now(), index);
    for (const p of data.plans) {
      if (p.version !== 2 || plan.summary(data, p, index).closed) continue;
      const diagnosis = data.diagnoses.find(d => d.id === p.diagnosisId);
      check(p === data.plans.at(-1) && output.view.state === 'completed' &&
        data.rounds.some(r => r.assessmentId === output.view.id && diagnosis.roundIds.includes(r.id)), 'orphan plan');
    }
    output.counts = { assessments: data.assessments.length, rounds: data.rounds.length,
      plans: data.plans.length, reports: data.matchReports?.length ?? 0 };
    return output;
  } catch {
    throw new Error('教练备份损坏、版本不支持或记录不完整，请换用其他备份');
  }
}

// A launch is intentionally ephemeral. Reloading or pausing drops it, not the last saved round.
function createSession() {
  let pending;
  return (set, raw, action, now) => {
    if (action.type === 'preview') return { counts: inspectBackup(set, action.backup, now).counts };
    if (action.type === 'restore' || action.type === 'clear') {
      const output = action.type === 'restore' ? inspectBackup(set, action.backup, now) :
        transition(set, null, { type: 'read' }, now);
      pending = undefined;
      return output;
    }
    if (action.type === 'finish') {
      check(pending && action.token === pending.token && action.id === pending.id &&
        action.index === pending.index && action.planId === pending.planId, '本轮已中断或已结算，请重新启动');
    }
    const output = transition(set, raw, action, now);
    if (action.type !== 'read') pending = output.launch;
    return output;
  };
}
module.exports = { createSession, inspectBackup };
