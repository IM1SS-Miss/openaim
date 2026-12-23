'use strict';
const { ask } = require('../cn-knowledge.cjs');
const drills = {
  switch: ['定点切换', '定点切换', '先确认目标再点，比较同点序的命中和耗时。'],
  precision: ['小靶微调', '微调', '先减速确认小靶圆心，再回到原节奏。'],
  track: ['横移跟枪', '跟枪', '先跟住直线段，再观察两端换向时是否脱离。'],
  stop: ['停步单点', '停步单点', '每靶按下再松开 A 或 D，确认松键后点击。'],
};
const count = n => Number.isSafeInteger(n) && n >= 0;
const pct = n => n.toFixed(1) + '%';

// Keep only completed observations. Never reuse desktop IDs, messages or full assessment snapshots.
function observation(s) {
  if (!s || s.done !== true || !Object.hasOwn(drills, s.mode) || typeof s.retest !== 'boolean' ||
      typeof s.easy !== 'boolean' || ![s.hits,s.samples,s.early,s.missing,s.width].every(count) || !s.width ||
      !Number.isFinite(s.elapsed) || s.elapsed <= 0 || s.hits + s.early + s.missing > s.samples ||
      (s.mode !== 'stop' && (s.early || s.missing)) ||
      (s.mode === 'track' ? !s.samples || s.elapsed < 15000 : s.samples !== 16)) return null;
  const { mode, retest, easy, width, hits, samples, early, missing, elapsed } = s;
  return { mode, retest, easy, width, hits, samples, early, missing, seconds: +(elapsed/1000).toFixed(2) };
}

function projection(view) {
  if (view?.state !== 'completed') return [];
  const rows = [];
  for (const item of view.items) {
    if (!item.reviewed || item.issue || !['placement','duel'].includes(item.ability) || !Number.isFinite(item.median)) continue;
    const valid = item.runs.filter(r => !r.issue && count(r.hits) && count(r.shots) && r.shots && r.hits <= r.shots);
    if (!valid.length || valid.length !== item.valid) continue;
    const record = item.diagnosis?.record;
    const repeated = record && valid.length === 3 && valid.every(r => r.shots >= 10);
    rows.push({ ability: item.ability, name: item.ability === 'duel' ? '守点对枪' : '定位与首发',
      counts: valid.map(r => [r.hits,r.shots]), engine: valid[0].snapshot?.engine, median: item.median,
      delta: item.delta, finding: repeated ? record.observation : null,
      confidence: repeated ? record.confidence : null,
      selected: view.recommendation?.scene?.ability === item.ability,
      pending: !!view.plan && !view.plan.closed && view.plan.ability === item.ability });
  }
  return rows.sort((a,b) => Number(b.selected) - Number(a.selected));
}

function groupFor(rows, mode) {
  const latest = rows.find(r => !mode || r.mode === mode);
  if (!latest) return [];
  return rows.filter(r => r.mode === latest.mode && r.width === latest.width &&
    r.easy === latest.easy && r.retest === latest.retest && r.layout === latest.layout).slice(0,3);
}

function describeLab(group) {
  const { mode, easy, retest } = group[0];
  const unit = mode === 'track' ? '帧覆盖' : mode === 'stop' ? '合规命中' : '命中';
  const runs = group.map(r => r.hits + '/' + r.samples + ' ' + unit + ' · ' + pct(100*r.hits/r.samples) + ' · ' + r.seconds + ' 秒');
  let summary = '专项 · ' + drills[mode][0] + (easy ? ' · 简易' : ' · 标准') + (retest ? '复测' : '练习') +
    '，最近 ' + group.length + ' 轮（新到旧）\n' + runs.join('，');
  const errors = key => group.reduce((n,r) => n+r[key],0);
  if (mode === 'stop') summary += '。未松键 ' + errors('early') + ' 次，漏按 ' + errors('missing') + ' 次。仅检查输入顺序。';
  const mistakes = r => mode === 'stop' ? r.early + r.missing > 0 : r.hits * 2 < r.samples;
  const flags = group.filter(mistakes).length;
  const repeated = group.length === 3 && flags >= 2 && (mode !== 'track' || group.every(r => r.samples >= 150));
  const confidence = repeated ? (flags === 3 ? '中' : '低') : '初步观察';
  const basis = repeated ? flags + '/3 轮' + (mode === 'stop' ? '有输入顺序错误' : '低于一半') + '，试行提示，仅用于选择练习。' :
    '尚无足够重复异常，单轮或缺帧数据只作观察。';
  const goal = mode === 'stop' && errors('missing') > errors('early') ? '先确保每个新靶都有一次新的横移输入。' :
    mode === 'stop' && !errors('early') && !errors('missing') ? '本组按键顺序合规，下一轮观察点击是否落在圆内。' : drills[mode][2];
  if (group[0].shots?.length) {
    const { analyzeRun } = require('./shot-analysis.cjs');
    const latest = analyzeRun(group[0]);
    const direction = Object.entries(latest.directions).map(([d,n]) => d + n).join('、');
    summary += '\n最近一轮落点误差中位数 ' + latest.medianError.toFixed(1) + ' 个画布单位。合规脱靶 ' +
      latest.misses + ' 枪（' + direction + '）。方向相对靶心，无法据此确定过甩。';
  }
  return { summary, confidence, basis, mode, easy, goal, repeated, group };
}

function describeCoach(row) {
  const summary = '个人教练 · ' + row.name + ' · ' + row.engine + '，' + row.counts.length + ' 轮有效计分 ' +
    row.counts.map(c => c.join('/')).join('、') + '，中位数 ' + pct(row.median) +
    (Number.isFinite(row.delta) ? '，相对初测 ' + row.delta.toFixed(1) + ' 个百分点' : '') + '。';
  const goal = row.ability === 'duel' ? '在原教练的守点场景确认入角后开枪。二维靶不能检验架点身位。' : drills.switch[2];
  return { summary, confidence: row.finding ? row.confidence === 'medium' ? '中' : '低' : '初步观察',
    basis: row.finding || '本次未形成可用的重复异常诊断。', repeated: !!row.finding, goal,
    mode: row.ability === 'placement' ? 'switch' : null, row };
}

function advise(question, category, rows, coach) {
  const q = typeof question === 'string' ? question.trim().slice(0,256) : '';
  let result = ask(q,{ category });
  const general = /长期|档案|逐枪|趋势|进步|训练数据|个人训练|今天练|今天怎么练|练什么|怎么练习好|薄弱|优先练|我的训练|我的成绩|训练计划|最近|上一轮|本轮|推荐|个性化|分析我|表现如何|复盘我|有效样本|我的枪法|我的命中率/.test(q);
  const broad = general && result.matches.length && result.matches.every(card =>
    card.terms.every(term => ['枪法','命中率','练枪'].includes(term)));
  const primary = broad ? null : result.matches[0];
  if (!primary && (!general || (!broad && result.reason !== 'unmatched') || category === 'position')) return result;
  const position = primary?.category === 'position';
  if (position && primary.knowledgeId !== 'hold') return { ...result, evidence: '个人证据不足。枪数无法判断身位，请按下方条件核对本人画面。' };
  const mode = primary?.knowledgeId === 'bias' ? rows.find(r => r.mode !== 'track')?.mode || 'switch' : primary?.recommendedDrill;
  if (primary && !mode && !position) return { ...result, evidence: '本机没有直接测量这个动作，以下仅供复核。' };
  const ability = position ? 'duel' : mode === 'switch' ? 'placement' : null;
  const baseline = coach.find(r => primary ? r.ability === ability : category !== 'aim' || r.ability === 'placement');
  const group = position ? [] : groupFor(rows, mode);
  let lab = group.length ? describeLab(group) : null;
  const latestOnly = /上一轮|本轮|最近一轮|逐枪|趋势/.test(q);
  if (!primary && !latestOnly) {
    // Prefer a repeating signal over a single recent sample. Do not rank unlike percentages.
    for (const id of new Set(rows.map(r => r.mode))) {
      const candidate = describeLab(groupFor(rows, id));
      if (candidate.repeated) { lab = candidate; break; }
    }
  }
  const origin = baseline && describeCoach(baseline);
  const chosen = origin && (!lab || /基准|初测|原教练|评估/.test(q) ||
    (!primary && !latestOnly && baseline.selected && !lab.repeated)) ? origin : lab;
  if (!chosen) return { ...result, evidence: '个人证据不足。请先完成对应练习或个人教练评估，未测量不代表薄弱。' };
  if (!primary) result = ask(chosen.mode ? drills[chosen.mode][1] : '架枪', { category });
  const other = chosen === lab ? origin : lab;
  const rounds = chosen.repeated ? 2 : 1;
  const plan = chosen.mode && result.matches.length && !primary?.clip ? { mode: chosen.mode, easy: chosen.easy ?? false, rounds,
    label: drills[chosen.mode][0] + ' · ' + rounds + ' 轮练习 + 1 轮复测' } : null;
  let history;
  if (chosen === lab && chosen.group[0].source === 'lab') {
    const { trend } = require('./shot-analysis.cjs');
    const t = trend(rows.filter(r => r.mode === chosen.mode));
    history = t.before ? '同条件前后三轮中位数 ' + pct(t.before.rate) + ' → ' + pct(t.after.rate) +
      '，用时 ' + t.before.seconds + ' → ' + t.after.seconds + ' 秒。' : '趋势样本 ' + t.n + '/6 轮，暂不判断变化。';
  }
  const evidence = [chosen.summary, history, '个人判断 · ' + chosen.confidence + '。' + chosen.basis,
    '下一步建议　' + chosen.goal, plan?.label,
    baseline?.pending && '原教练仍有进行中的计划，专项不计入该计划。',
    other && other.summary + '（单列，不合并）', '这些成绩无法确定失误原因或实战表现。'].filter(Boolean).join('\n');
  return { ...result, evidence, plan, confidence: chosen.confidence };
}

function createAdvisor(history) {
  let rows = [], coach = [];
  return {
    assess(view, reset = false) { coach = projection(view); if (reset) rows = []; },
    record(s) {
      const row = observation(s);
      if (!row) throw Error('没有完整的专项成绩');
      rows = [row, ...rows].slice(0,60);
    },
    clear() { rows = []; },
    query(text, category, include = true) { return advise(text, category, include ? (history ? history() : rows) : [], include ? coach : []); },
  };
}
module.exports = { createAdvisor, observation, projection };
