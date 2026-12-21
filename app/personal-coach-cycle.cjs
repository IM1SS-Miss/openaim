const { isDeepStrictEqual: same } = require('node:util');
const { newId } = require('./personal-coach-model.cjs');
const { summary } = require('./personal-coach-plan.cjs');
const week = 7 * 24 * 60 * 60 * 1000;

function record(data, assessment, action, now) {
  const { goal, opportunities, successes, difficulty } = action;
  const reports = data.matchReports ??= [];
  if (action.previous !== (reports.at(-1)?.id ?? null)) throw new Error('对局记录已变化，请重新打开');
  if (![opportunities, successes].every(n => Number.isSafeInteger(n) && n >= 0) || successes > opportunities)
    throw new Error('请填写非负整数，成功次数不能超过机会次数');
  if (!['headLine', 'stop', 'angle'].includes(goal) || !['easy', 'medium', 'hard'].includes(difficulty))
    throw new Error('请选择观察目标和主观难度');
  reports.push({ id: newId(), version: 1, assessmentId: assessment.id, createdAt: now,
    goal, opportunities, successes, difficulty });
}

// Each point is compared to the same original assessment. Never bridge a gap with a prior retest.
function trend(view) {
  return { id: view.id, at: view.startedAt, items: view.items.filter(i => i.reviewed).map(item => {
    const issue = item.issue || (item.valid !== 3 ? '有效计分轮不足 3 轮' : null);
    return { ability: item.ability, issue, value: issue ? null : item.median,
      delta: issue ? null : item.delta, spread: issue ? null : item.range[1] - item.range[0] };
  }) };
}

function adjust(data, view, point, sessions, due) {
  const choice = (kind, reason, pace = 'normal', cap = 4) => ({ kind, reason, pace, cap });
  const focus = view.recommendation?.scene;
  const latest = sessions.at(-1);
  const item = point.items.find(i => i.ability === focus?.ability);
  if (!focus) {
    const gap = point.items.find(i => i.issue);
    return gap ? choice('复核', gap.issue + '，请在原条件下重测该项。') :
      choice('观察', view.recommendation.message);
  }
  if (latest?.feedback === 'fatigued') return choice('减量', '上次反馈疲劳，先休息，下次最多练 2 轮。', 'slow', 2);
  if (latest?.skipped) return choice('减量', '上次有跳过，按可用时间缩短计划，不补练。', 'slow', 2);
  if (due) return choice('复测', '请按初测条件复测。复测前如需练习，先用减压短组。', 'slow', 2);
  if (item.delta !== null && item.delta <= -10 + 1e-9)
    return choice('减压', '本项复测中位数比原始初测低至少 10 个百分点，先放慢节奏。', 'slow');
  if (item.spread >= 20 - 1e-9) return choice('巩固', '本项计分轮极差达到 20 个百分点，先稳定节奏。', 'slow');
  if (!latest || latest.sceneId !== focus.id) return choice('起步', '本项还没有本周期练习结果，按本次评估的纠错提示开始。');
  if (latest.feedback === 'bored') return choice('换练法', '上次反馈枯燥，改为短组，每轮只检查一个动作。', latest.pace, 2);
  if (['rushed','difficult'].includes(latest.feedback))
    return choice('减压', '上次反馈仓促或难度偏高，放慢动作并缩短练习。', 'slow', 2);
  const pair = latest.runs.slice(-2);
  if (pair.length < 2 || pair.some(r => r.issue || r.shots < 10))
    return choice('保持', '最近一次缺少连续两轮有效样本（每轮至少 10 枪），暂不进阶。', latest.pace);
  const [a,b] = pair;
  const snapshot = r => data.rounds.find(row => row.id === r.id).snapshot;
  if (a.pace !== b.pace || !same(snapshot(a), snapshot(b)))
    return choice('复核', '最近两轮节奏或设置不同，先在相同条件下练习。', latest.pace);
  if (Math.abs(a.value - b.value) >= 20 - 1e-9)
    return choice('巩固', '最近两轮相差至少 20 个百分点，先稳定开火节奏。', 'slow');
  if (!a.met && !b.met) return choice('减压', '最近两轮均未达标，请先检查疲劳和动作理解。', 'slow', 2);
  if (a.met && b.met && latest.feedback === 'steady') return a.pace === 'slow' ?
    choice('进阶', '减压连续两轮达标且自评稳定，可恢复标准节奏。') :
    choice('保持', '连续两轮达标且自评稳定，保持标准节奏，通过复测确认变化。');
  return choice('保持', '需要连续两轮达标且自评动作稳定，先保持当前节奏。', latest.pace);
}

function review(data, view, now, report) {
  const root = view.baselineId ?? view.id;
  const series = data.assessments.filter(a => a.state === 'completed' && (a.baselineId ?? a.id) === root);
  const points = series.map(a => trend(a.id === view.id ? view : report(a)));
  // A diagnosis can contain both initial and retest rounds. The final evidence round owns the plan.
  const rounds = new Map(data.rounds.map(r => [r.id, r]));
  const owner = new Map(data.diagnoses.map(d => [d.id, rounds.get(d.roundIds.at(-1)).assessmentId]));
  const periods = new Map(series.map(a => [a.id, []]));
  for (const p of data.plans) {
    const group = periods.get(owner.get(p.diagnosisId));
    if (group && p.version === 2) {
      const session = summary(data, p);
      if (session.closed) group.push(session);
    }
  }
  const current = periods.get(view.id);
  const dueReason = !view.hasBaseline ? null : now - view.startedAt >= week ? '距上次评估已满 7 天。' :
    current.filter(s => s.runs.length).length >= 3 ? '本周期已练习 3 次或以上。' : null;
  const due = !!dueReason;
  // Immediately after retesting, recap the just-ended period until the first new plan closes.
  const previous = !current.length && series.length > 1;
  const sessions = previous ? periods.get(series.at(-2).id) : current;
  const sum = fn => sessions.reduce((total, session) => total + fn(session), 0);
  const matches = (data.matchReports ?? []).filter(m => periods.has(m.assessmentId));
  const last = matches.at(-1);
  const transfer = !last ? null : !last.opportunities ? '本局没有观察机会，下局继续观察同一目标。' :
    last.difficulty === 'hard' || last.successes < last.opportunities ?
      '下局先复盘一次没做到或吃力的情境，检查信息与出枪压力，不自动增加练枪量。' :
      '下局再观察同一动作，单次自评不能确认实战进步。';
  return { due, dueReason, previous, points, planned: sum(s => s.rounds), completed: sum(s => s.runs.length),
    seconds: sessions.every(s => s.playedSec !== null) ? sum(s => s.playedSec) : null,
    adjustment: adjust(data, view, points.at(-1), sessions, due),
    matches, previousMatch: data.matchReports?.at(-1)?.id ?? null, transfer };
}
module.exports = { review, record };
