// Protocol v1 has three scored rounds per ability. These are review triggers,
// not population benchmarks or estimates of the probability of a bad habit.
const { comparable, accuracy } = require('./personal-coach-model.cjs');
const { matchesReview } = require('./personal-coach-scenes.cjs');

const rules = Object.freeze({ version: 1, minShots: 10, minRepeats: 2, dropPoints: 10 });
const format = value => `${value.toFixed(1)}%`;
// Use exact ratios so rounding at the display precision never triggers a rule.
function difference(a, b) {
  return BigInt(a.hits) * BigInt(b.shots) - BigInt(b.hits) * BigInt(a.shots);
}

function diagnose(data, assessment, entry, issue, config = rules) {
  if (!entry.reviewed || assessment?.state !== 'completed') return null;
  const { minShots, minRepeats, dropPoints, version } = config;
  if (![minShots, minRepeats, dropPoints, version].every(n => Number.isSafeInteger(n) && n > 0) ||
      minRepeats < 2 || minRepeats > 3 || dropPoints > 100) throw new Error('诊断规则参数无效');
  if (issue || assessment.protocolVersion !== 1) return { message: `${issue || '协议版本变化'}，暂不诊断。` };

  const scenes = new Map(data.scenes.map(s => [s.id, s]));
  const scored = id => data.rounds.filter(r => r.assessmentId === id && r.phase === 'scored' &&
    scenes.get(r.sceneId)?.ability === entry.ability);
  const current = scored(assessment.id);
  const base = assessment.baselineId ? scored(assessment.baselineId) : [];
  const all = [...base, ...current];
  if (current.length !== 3 || (assessment.baselineId && base.length !== 3) ||
      !all.every(r => matchesReview(scenes.get(r.sceneId), r.snapshot) && comparable(data, current[0].id, r.id))) {
    return { message: '需要 3 轮完整、同条件的计分记录。请检查上方各轮的无效原因。' };
  }
  const short = all.filter(r => r.shots < minShots);
  if (short.length) return { message: `样本不足：${short.length} 轮少于 ${minShots} 枪，仅展示成绩。` };

  const reference = base.length ? [...base].sort((a, b) => Number(difference(a, b)))[1] : null;
  // Test unrounded percentages. A difference exactly on the boundary counts.
  const below = r => reference && 100n * difference(reference, r) >=
    BigInt(dropPoints) * BigInt(reference.shots) * BigInt(r.shots);
  const misses = r => r.hits < r.shots - r.hits;
  const decline = current.filter(below).length;
  const frequent = current.filter(misses).length;
  const dropping = decline >= minRepeats;
  if (!dropping && frequent < minRepeats) {
    return { message: decline || frequent ? `异常未在至少 ${minRepeats} 轮重复出现，先观察下次同条件表现。` :
      '本次没有触发重复异常提示。' };
  }
  const test = dropping ? below : misses;
  const count = dropping ? decline : frequent;
  const condition = dropping ? `比初测中位数 ${format(accuracy(reference).value)} 低至少 ${dropPoints} 个百分点` : '未命中枪数多于命中枪数';
  const focus = entry.ability === 'placement' ? '瞄准固定目标后再开火' : '守住一个出枪角度，确认目标后再开火';
  const verify = `先用较慢节奏练习“${focus}”，再按原节奏同条件复测 3 轮，查看是否仍有至少 ${minRepeats} 轮${condition}。`;
  const explanation = dropping ? '这次有多轮命中率低于你自己的基线，值得复核能否重现。' :
    '这次有多轮过半的射击未命中，可以先复核开火时机。';
  const evidence = (rows, label) => rows.map((r, i) => ({ id: r.id, label: `${label}第 ${i + 1} 轮`,
    hits: r.hits, shots: r.shots, value: accuracy(r).value, flagged: rows === current && test(r) }));
  const rows = [...(dropping ? evidence(base, '初测') : []), ...evidence(current, base.length ? '复测' : '')];
  const ruleVersion = `${dropping ? 'baseline-drop' : 'miss-majority'}:v${version}`;
  const record = {
    id: `${assessment.id}:${entry.ability}:${ruleVersion}`, ruleVersion, metric: 'accuracy',
    confidence: count === 3 ? 'medium' : 'low', observation: `本次 3 轮中有 ${count} 轮${condition}。`,
    explanation, verify, roundIds: rows.map(r => r.id),
  };
  const { version: sceneVersion, difficulty } = scenes.get(current[0].sceneId);
  const { weapon, durationSec, sensitivity } = current[0].snapshot;
  return {
    record, rows, title: dropping ? '多轮低于个人基线' : '多轮未命中过半',
    basis: `${count}/3 轮符合，${count === 3 ? '仅覆盖一次评估中的三轮' : '有一轮未达到提示条件'}。`,
    scope: `场景 v${sceneVersion} · ${difficulty} · ${current[0].source === 'native' ? '原生' : 'Web'} · ${weapon} · ${durationSec} 秒 · 灵敏度 ${sensitivity}`,
    alternative: '目标出现顺序、开火节奏或当日状态都可能影响命中率，仅凭枪数无法确定原因。',
    threshold: `规则 v${version}（待校准）· 每轮至少 ${minShots} 枪，3 轮中至少 ${minRepeats} 轮符合。`,
  };
}
module.exports = { diagnose, rules };
