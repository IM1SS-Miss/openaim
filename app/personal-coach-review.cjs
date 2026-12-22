const { isDeepStrictEqual: same } = require('node:util');
const { rules } = require('./personal-coach-diagnosis.cjs');

// A practice prompt, never a new diagnosis, plan trigger or score.
const minFirst = 3;
function review(runs, ability, issue, practice = false) {
  if (!runs.some(r => r.first)) return null;
  const base = runs[0];
  const required = practice ? rules.minRepeats : 3;
  if (issue || runs.some(r => r.issue || !same(r.snapshot, base.snapshot) || r.pace !== base.pace)) {
    return { message: '各轮条件或节奏不同，或有无效记录。请分轮查看首枪。' };
  }
  if (runs.length < required || runs.some(r => r.shots < rules.minShots || !r.first || r.first.total < minFirst)) {
    return { message: '首枪样本不足。需要同条件' + (practice ? '至少 2' : '完整 3') +
      ' 轮，每轮至少 10 枪，且移动输入归零后有 3 次首枪。' };
  }
  const flagged = runs.filter(({ first: f }) => f.moving >= f.total - f.moving && f.movingHits < f.moving - f.movingHits);
  if (flagged.length < rules.minRepeats) return { message: '首枪记录未达到重复提示条件，继续按原目标练习。' };
  const slots = flagged.map(r => r.slot).join('、');
  const action = ability === 'duel' ? '守住一个角度，停稳后等目标进入准星再打第一枪。' :
    '横移到下一个固定点，停稳并确认准星位置后再点射。';
  return {
    message: '第 ' + slots + ' 轮中，至少一半首枪仍在移动，这些枪过半未命中。',
    suggestion: action + '下轮对照首枪命中数和移动次数。',
    roundIds: flagged.map(r => r.id),
  };
}

module.exports = { review };
