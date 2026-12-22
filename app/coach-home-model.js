/* Shared, read-only presentation data for the coach home and its tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.__aimCoachHomeModel = api;
})(globalThis, () => {
  'use strict';
  const abilities = Object.freeze([
    Object.freeze({ id: 'placement', map: 'triad', point: 'C Long', name: 'Haven', practiceMap: 'bonsai', code: '6973bd707a594514' }),
    Object.freeze({ id: 'duel', map: 'juliett', point: 'Lower Mid', name: 'Sunset', practiceMap: 'juliett', code: '05b7da6c9f364aac' }),
  ]);
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  const nonnegative = n => finite(n) && n >= 0 ? n : 0;
  const dayKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  function weekActivity(hours, now = new Date()) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      const key = dayKey(date);
      const future = key > dayKey(now);
      return { key, date, seconds: future ? 0 : nonnegative(hours?.days?.[key]), today: key === dayKey(now), future };
    });
    return { days, seconds: days.reduce((sum, d) => sum + d.seconds, 0), activeDays: days.filter(d => d.seconds > 0).length };
  }
  function task(view) {
    if (!view) return { kind: 'loading', action: null };
    const step = view.lobby?.step || 'initial';
    const base = { kind: step, progress: view.progress || 0, total: view.total || 8, next: view.next || null };
    if (step === 'practice' || step === 'blocked') {
      const p = view.plan;
      return { ...base, progress: p.index, total: p.rounds, completed: p.runs.length, skipped: p.skipped,
        action: step === 'blocked' ? 'details' : 'launch',
        extra: { planId: p.id, index: p.index }, map: view.recommendation?.scene?.mapId || abilities.find(a => a.id === p.ability)?.practiceMap || 'triad' };
    }
    if (step === 'paused') return { ...base, action: 'resume', map: abilities.find(a => a.id === view.next?.ability)?.map || 'triad' };
    if (step === 'active') return { ...base, action: view.next ? 'launch' : 'details', extra: {},
      map: abilities.find(a => a.id === view.next?.ability)?.map || 'triad' };
    if (step === 'plan') return { ...base, action: 'plan', map: view.recommendation?.scene?.mapId || 'triad' };
    if (step === 'retest') return { ...base, action: 'start', extra: { retest: true }, map: 'triad' };
    return { ...base, action: 'start', extra: {}, map: 'triad' };
  }
  function assessmentRows(view) {
    return abilities.map((ability, index) => {
      const item = view?.items?.find(i => i.ability === ability.id);
      const begin = index * 4;
      const progress = Math.max(0, Math.min(4, (view?.progress || 0) - begin));
      return { ...ability, progress, total: 4, valid: item?.valid || 0,
        status: progress === 4 ? 'done' : view?.next?.ability === ability.id && view.state === 'active' ? 'current' : 'pending',
        item };
    });
  }
  function planRows(plan) {
    if (!plan) return [];
    return Array.from({ length: plan.rounds }, (_, i) => {
      const run = plan.runs.find(r => r.slot === i + 1);
      return { number: i + 1, seconds: 60, rest: i < plan.rounds - 1 ? 30 : 0, run,
        status: run ? run.issue ? 'invalid' : 'done' : i < plan.index ? 'skipped' : i === plan.index && !plan.closed ? 'current' : 'pending' };
    });
  }
  function planEstimate(view, budgetMin, tired) {
    const minutes = Number(budgetMin);
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440) return null;
    const rounds = Math.min(view?.cycle?.adjustment?.cap ?? 4, tired ? 2 : 4, Math.floor((minutes * 60 + 30) / 90));
    return { rounds, seconds: 60 * rounds + 30 * (rounds - 1) };
  }
  function metrics(view) {
    return abilities.map(a => {
      const item = view?.items?.find(i => i.ability === a.id);
      const value = item && !item.issue && finite(item.median) && item.valid > 0 ? item.median : null;
      return { ...a, item, value, provisional: value !== null && item.valid < 3,
        delta: item && !item.issue && finite(item.delta) ? item.delta : null,
        valid: item?.valid || 0 };
    });
  }
  return Object.freeze({ abilities, dayKey, weekActivity, task, assessmentRows, planRows, planEstimate, metrics });
});
