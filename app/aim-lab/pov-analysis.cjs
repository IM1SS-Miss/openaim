'use strict';
const CATEGORIES = Object.freeze(['aim','movement','position','decision','utility','information']);
const OBSERVABLE = Object.freeze(['crosshairHeight','crosshairOffset','movementState','shot','peek','scope','reposition','utilityCast','visibleEnemy','visibleTeammate','minimapCheck','roundState']);
const HIDDEN = Object.freeze(['serverHitRegistration','exactMousePath','unseenEnemyLocation','voiceIntent','teamComms','trueReactionTime','weaponRecoveryMs','inputTick']);
const finite = n => Number.isFinite(n);
const text = (s,max=240) => typeof s === 'string' ? s.trim().slice(0,max) : '';
const id = s => typeof s === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(s);
const inRange = (n,min,max) => finite(n) && n >= min && n <= max;
function validateSource(source) {
  if (!source || !['local_pov','replay_pov','coach_vod','pro_pov'].includes(source.kind)) throw Error('POV 来源类型无效');
  if (!id(source.id) || !text(source.title) || !text(source.url,600).match(/^(https?|file):\/\//)) throw Error('POV 来源缺少可追溯编号、标题或链接');
  if (source.durationMs != null && !inRange(source.durationMs,1,24*60*60*1000)) throw Error('POV 时长无效');
  return { id:source.id, kind:source.kind, title:text(source.title), url:text(source.url,600), player:text(source.player,120), team:text(source.team,120), map:text(source.map,80), match:text(source.match,160), durationMs:source.durationMs ?? null, version:text(source.version,40), rights:text(source.rights,240) };
}
function validateEvent(event, source) {
  if (!event || !id(event.id) || !CATEGORIES.includes(event.category) || !OBSERVABLE.includes(event.type) || !inRange(event.startMs,0,source.durationMs ?? 24*60*60*1000) || !inRange(event.endMs,event.startMs,source.durationMs ?? 24*60*60*1000) || event.endMs === event.startMs) throw Error('POV 事件缺少有效的类型或时间范围');
  const observation = text(event.observation,800);
  if (!observation) throw Error('POV 事件必须有画面观察');
  const confidence = ['low','medium','high'].includes(event.confidence) ? event.confidence : 'low';
  const evidence = Array.isArray(event.evidence) ? event.evidence.filter(x => ['frame','subtitle','replay_state','manual'].includes(x)) : [];
  return { id:event.id, category:event.category, type:event.type, startMs:event.startMs, endMs:event.endMs, observation, action:text(event.action,500), alternative:text(event.alternative,500), metric:text(event.metric,240), confidence, evidence, reviewer:text(event.reviewer,120), hiddenClaims:Array.isArray(event.hiddenClaims) ? event.hiddenClaims.filter(x => HIDDEN.includes(x)) : [] };
}
function createCase(input) {
  const source = validateSource(input?.source);
  const events = Array.isArray(input?.events) ? input.events.map(e => validateEvent(e,source)) : [];
  const seen = new Set();
  for (const event of events) { if (seen.has(event.id)) throw Error('POV 事件编号重复'); seen.add(event.id); }
  return { version:1, source, events, restrictions:['POV 只能证明画面中可见的动作和状态','没有多视角或回放状态时，不判断同时暴露、补枪线和敌人未知位置','没有可靠逐字字幕时，不把讲解者的意图当作玩家动作证据','不从 POV 推断服务器命中判定、精确鼠标轨迹、真实反应时间或武器恢复毫秒数'] };
}
function summarize(caseFile) {
  const byCategory = Object.fromEntries(CATEGORIES.map(category => [category,0]));
  for (const event of caseFile?.events ?? []) byCategory[event.category]++;
  return { source:caseFile?.source ? { id:caseFile.source.id, kind:caseFile.source.kind, title:caseFile.source.title } : null, events:caseFile?.events?.length ?? 0, byCategory, highConfidence:(caseFile?.events ?? []).filter(e => e.confidence === 'high').length, limitations:caseFile?.restrictions ?? [] };
}
module.exports = { CATEGORIES, OBSERVABLE, HIDDEN, validateSource, validateEvent, createCase, summarize };
