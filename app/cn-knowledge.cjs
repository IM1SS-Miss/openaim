'use strict';
const library = require('./aim-lab/knowledge.json');
const review = require('./aim-lab/review-manifest.json');
const { createHash } = require('node:crypto');
function verified(book, card) {
  const source = book.sources[card.source];
  if (book.version !== review.version || source?.active !== true) return false;
  if (source.media || card.clip) {
    const { startMs, endMs, observation } = card.clip || {};
    if (card.reviewStatus !== 'frames_checked' || !observation || !source.media ||
        !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 ||
        endMs <= startMs || endMs > source.media.durationMs) return false;
  } else if (card.reviewStatus !== 'source_checked') return false;
  const digest = createHash('sha256').update(JSON.stringify([card, source])).digest('hex');
  return review.cards[card.knowledgeId] === digest;
}
// Resolve only the pinned official file, never a URL supplied by a renderer or a question.
function replay(id) {
  const card = library.cards.find(c => c.knowledgeId === id);
  if (!card?.clip || !verified(library, card)) return null;
  const url = new URL(library.sources[card.source].media.url);
  if (url.origin !== 'https://cmsassets.rgpub.io' || !url.pathname.endsWith('.mp4')) return null;
  url.hash = 't=' + card.clip.startMs/1000 + ',' + card.clip.endMs/1000;
  return url.href;
}
function timeLabel(ms) {
  return String(Math.floor(ms/60000)).padStart(2,'0') + ':' + (ms%60000/1000).toFixed(3).padStart(6,'0');
}
function citationFor(card, source) {
  if (!card.clip) return source;
  const { startMs, endMs } = card.clip;
  const segment = timeLabel(startMs) + '–' + timeLabel(endMs);
  return { ...source, title:source.title + ' · ' + segment, segment, url:replay(card.knowledgeId) };
}
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s/g, '');
const gap = (answer, reason = 'unsupported') => ({ answer, reason, matches: [] });

function confidenceFor(source) {
  if (source?.media) return { level:'low', label:'低', reason:'画面提供实例，练习效果和个人原因仍需验证' };
  if (source?.kind?.includes('官方训练任务')) return { level:'medium', label:'中', reason:'项目练法参考了官方列出的任务类型' };
  if (source?.kind?.includes('原始研究')) return { level:'medium', label:'中', reason:'研究描述了相近任务，练习效果待验证' };
  if (source?.kind?.includes('官方机制')) return { level:'medium', label:'中', reason:'官方说明支持背景机制，练习步骤由项目设计' };
  return { level:'low', label:'低', reason:'历史案例或未核实资料，不能当作当前版本参数' };
}
// The offline edition supplies references only. Never infer player traits or schedule a plan.
function ask(question, filters = {}, book = library) {
  const text = typeof question === 'string' ? normalize(question.slice(0, 256)) : '';
  if (/最新|当前版本|补丁|版本号|\d+\.\d+|毫秒|多少ms|精确点位/.test(text)) {
    return gap('没有对应版本的标定资料，请在当前游戏靶场复核。');
  }
  if (/kda|战绩|胜率|段位|诊断|我是不是|第\d+回合|这局|这场/.test(text)) {
    return gap('无法判断个人表现。请先对照本人画面标记初见、移动和点击，再查询具体动作。');
  }
  const matches = [];
  for (const card of book.cards) {
    const citation = book.sources[card.source];
    if (!verified(book, card)) continue;
    if (card.evidence !== 'general' && card.evidence !== filters.evidence) continue;
    if (card.gameVersion !== (filters.gameVersion ?? 'general') ||
        card.mapId !== (filters.mapId ?? null) || card.agentId !== (filters.agentId ?? null)) continue;
    if (filters.category && filters.category !== card.category) continue;
    if (filters.ability && filters.ability !== card.ability) continue;
    const terms = [...new Set([card.title, ...card.symptoms])].filter(term => text.includes(normalize(term)));
    if (!terms.length) continue;
    const score = Math.max(...terms.map(t => t.length)) + (terms.length - 1) * 0.5;
    matches.push({ ...card, citation:citationFor(card,citation), score, terms });
  }
  matches.sort((a, b) => b.score - a.score);
  if (!matches.length) return gap('没有匹配这些条件的资料。请核对版本或分类，试着描述一个动作，例如“转火时过甩”。', 'unmatched');
  const best = matches[0];
  // Generate from a single card so that alternatives stay separate and attributable.
  const answer = '如果符合「' + best.condition + '」，' + best.correction +
    ' ' + best.verificationMetric + ' ' + best.boundary + ' [' + best.knowledgeId + ']';
  return { answer, matches: matches.slice(0, 3).map(card => ({
    ...card, confidence: confidenceFor(card.citation),
  })) };
}
function clips() {
  return library.cards.filter(c => c.clip && verified(library,c)).map(c => ({
    knowledgeId:c.knowledgeId, title:c.title, category:c.category, video:library.sources[c.source].title,
  }));
}
module.exports = { ask, verified, clips, replay };
