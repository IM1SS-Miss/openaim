// Pure, read-only projection shared by the desktop UI and tests. Never include raw saves.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.__coachDialogPageIntegration = api;
})(globalThis, () => {
  'use strict';
  const abilities = { placement: '定位与首发', tracking: '跟枪与切换', duel: '守点对枪', preaim: '预瞄', movement: '移动与射击' };
  const list = a => Array.isArray(a) ? a.filter(x => x && typeof x === 'object') : [];
  const text = (s, max = 80) => typeof s === 'string' ? s.trim().replace(/[\x00-\x1f]/g, ' ').slice(0, max) : '';
  const finite = n => Number.isFinite(n) && n >= 0 ? n : null;
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
  const pct = n => finite(n) !== null && n <= 100 ? n : null;
  const codeOf = s => typeof s === 'string' && /^[a-f0-9]{16}$/i.test(s) ? s.toLowerCase() : '';
  const day = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  const dateAt = (d, offset) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
  function sessions(data, runs, names, now) {
    const scenes = new Map(list(data.scenes).map(s => [s.id, s]));
    const completed = new Map(list(data.completions).filter(c => c.state === 'completed').map(c => [c.roundId, c]));
    const known = new Map(), hidden = new Set();
    const valid = r => Number.isSafeInteger(r.createdAt) && r.createdAt > 0 && r.createdAt <= now && codeOf(r.shareCode);
    for (const r of list(runs)) {
      if (!valid(r)) continue;
      const id = r.id || r.shareCode + ':' + r.createdAt;
      if (r.deletedAt || r.watched || r.replay === true) { hidden.add(id); continue; }
      known.set(id, { ...r, phase: 'free' });
    }
    for (const r of list(data.rounds)) {
      if (!valid(r) || (!r.end && r.phase !== 'history')) continue;
      const id = String(r.id).replace(/^(coach-run:|legacy:)/, '');
      const prior = known.get(id);
      if (r.phase === 'history' && (prior || hidden.has(id))) continue;
      known.set(id, { ...prior, ...r, seconds: finite(completed.get(r.id)?.seconds) ?? finite(prior?.seconds),
        ability: scenes.get(r.sceneId)?.ability, engine: r.source, accuracy: r.reportedAccuracy ?? prior?.accuracy });
    }
    return [...known.values()].sort((a,b) => b.createdAt-a.createdAt).map(r => {
      const code = codeOf(r.shareCode), shots = count(r.shots);
      const hits = shots && count(r.hits) !== null && r.hits <= shots ? r.hits : null;
      const row = {
        date: day(new Date(r.createdAt)), name: names.get(code) || text(r.name || r.sceneName || r.title) || code,
        code, phase: text(r.phase, 16), engine: text(r.engine, 16) || null, ability: text(r.ability, 24) || null,
        seconds: finite(r.seconds), hits, shots, accuracy: hits !== null ? hits / shots * 100 : shots === 0 ? null : pct(r.accuracy),
        score: finite(r.score), eligible: typeof r.eligible === 'boolean' ? r.eligible : null,
      };
      if (row.eligible && r.first && count(r.first.total)) row.first = {
        total: count(r.first.total), hits: count(r.first.hits), moving: count(r.first.moving), movingHits: count(r.first.movingHits) };
      return row;
    });
  }
  function projectsFor(projects, query, important, focus) {
    const q = text(query, 6000).toLowerCase();
    const priority = i => {
      if (i.code === focus?.code && i.source === focus.source) return -1;
      if (q && (q.includes(i.code.slice(0,6)) || q.includes(i.name.toLowerCase()))) return 0;
      if (important.has(i.code)) return 1;
      if (i.playable && i.review) return 2;
      return i.playable ? 3 : 4;
    };
    const rows = list(projects).filter(i => codeOf(i.code)).map(i => ({
      code: codeOf(i.code), name: text(i.title || i.name) || codeOf(i.code), category: text(i.category, 16),
      source: text(i.source, 24), playable: i.playable === true, map: text(i.mapId, 24) || undefined,
      seconds: finite(i.seconds) ?? undefined, scoring: text(i.scoring, 20) || undefined,
      review: ['practice','baseline'].includes(i.review) ? i.review : undefined,
    }));
    const local = rows.filter(i => i.playable);
    const sorted = rows.filter(i => i.playable || priority(i) < 2).sort((a,b) => priority(a)-priority(b));
    const selected = sorted.slice(0, 160);
    return { projects: selected, projectCoverage: { total: rows.length, local: local.length, included: selected.length,
      hasMore: selected.length < rows.length, scope: '优先本机、清单、近期训练和问题明确提及的项目。' } };
  }
  function buildCoachContext({ data = {}, view = {}, hours, runs, lists, projects = [], query, focus, now = new Date() } = {}) {
    const monday = dateAt(now, -((now.getDay() + 6) % 7));
    const from = day(monday), today = day(now);
    const names = new Map();
    for (const i of projects) if (!names.has(i.code) || i.playable) names.set(i.code, text(i.title || i.name));
    const rows = sessions(data, runs, names, now.getTime());
    const weekly = rows.filter(r => r.date >= from && r.date <= today);
    const days = new Set(rows.map(r => r.date));
    let seconds = 0;
    const recorded = hours?.days && typeof hours.days === 'object' ? hours.days : {};
    for (const [date, n] of Object.entries(recorded)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(finite(n) > 0)) continue;
      if (date <= today) days.add(date);
      if (date >= from && date <= today) seconds += n;
    }
    for (const row of weekly) if (!finite(recorded[row.date])) seconds += row.seconds || 0;
    let streak = 0;
    for (let i = days.has(today) ? 0 : -1; days.has(day(dateAt(now, i))); i--) streak++;
    let hits = 0, shots = 0, samples = 0;
    for (const row of weekly) {
      if (row.hits !== null && row.shots > 0) { hits += row.hits; shots += row.shots; samples++; }
    }
    const plans = list(data.plans), completions = list(data.completions);
    const completed = new Map();
    for (const c of completions) if (c.state === 'completed' && c.at <= now.getTime()) {
      const p = completed.get(c.planId) || { count: 0, at: 0 };
      p.count++; p.at = Math.max(p.at, c.at);
      completed.set(c.planId, p);
    }
    const plansCompleted = plans.filter(p => {
      const done = completed.get(p.id);
      return done && done.count === p.rounds && done.at >= monday.getTime();
    }).length;
    const week = { from, through: today, seconds: Math.round(seconds), streak, activeDays: [...days].filter(d => d >= from && d <= today).length,
      rounds: weekly.length, hits, shots, samples, accuracy: shots ? hits / shots * 100 : null, plansCompleted };
    const metrics = Object.entries(abilities).map(([id, name]) => {
      const item = list(view.items).find(i => i.ability === id);
      const valid = count(item?.valid) || 0;
      const measured = !!item?.reviewed && !item.issue && valid > 0 && pct(item.median) !== null;
      return { id, name, valid, status: measured ? (valid < 3 ? 'provisional' : 'measured') : 'unmeasured',
        median: measured ? item.median : null, deltaPoints: measured && Number.isFinite(item.delta) ? item.delta : null,
        limit: text(item?.issue || item?.limit, 140),
        observation: text(item?.diagnosis?.record?.observation || item?.diagnosis?.message, 150) || undefined };
    });
    const recent = rows.slice(0, 20);
    const focused = projects.find(i => i.code === focus?.code && i.source === focus?.source);
    const projectHistory = focused && focused.playable ? rows.filter(row => row.code === focused.code) : [];
    const selectedProject = focused ? {
      code: codeOf(focused.code), name: text(focused.title || focused.name), source: text(focused.source, 24),
      playable: focused.playable === true, scoring: text(focused.scoring, 24), seconds: finite(focused.seconds),
      weapon: text(focused.weapon, 32), difficulty: text(focused.difficulty, 20),
      rating: finite(focused.rating), ratingCount: count(focused.ratingCount), playersWeek: count(focused.playersWeek),
      plays: count(focused.plays), recordedRounds: projectHistory.length, recent: projectHistory.slice(0, 10),
      description: text(focused.description, 250),
    } : undefined;
    const important = new Set(recent.map(r => r.code));
    let remainingItems = 240;
    const playlists = list(lists).slice(0, 25).map(p => ({
      name: text(p.name), size: list(p.items).length, items: list(p.items).slice(0, Math.min(30, remainingItems)).filter(x => codeOf(x.code)).map(i => {
        remainingItems--;
        const code = codeOf(i.code); important.add(code);
        return { code, name: text(i.version?.name || names.get(code)) || code, rounds: count(i.rounds) };
      }),
    }));
    const scenes = new Map(list(data.scenes).map(s => [s.id, s]));
    const planSummary = plans.slice(-10).reverse().map(p => {
      const scene = scenes.get(p.sceneId);
      const code = codeOf(scene?.shareCode);
      if (code) important.add(code);
      return { name: text(names.get(code) || (view.plan?.id === p.id ? view.plan.name : '')) || code, code,
        ability: text(scene?.ability), goal: text(p.goal, 140), budgetMin: count(p.budgetMin), rounds: count(p.rounds),
        completed: completed.get(p.id)?.count ?? 0, skipped: completions.filter(c => c.planId === p.id && c.state === 'skipped').length,
        feedback: text(p.feedback) || undefined };
    });
    const reports = list(data.matchReports).slice(-5).map(r => ({ goal: text(r.goal), successes: count(r.successes),
      opportunities: count(r.opportunities), difficulty: text(r.difficulty) }));
    return {
      week, abilities: metrics, recent, plans: planSummary, playlists, matchSelfReports: reports,
      assessment: { state: text(view.state), progress: count(view.progress), total: count(view.total) },
      recommendation: view.recommendation?.scene ? { name: text(view.recommendation.name), goal: text(view.recommendation.goal),
        code: codeOf(view.recommendation.scene.shareCode) } : undefined,
      ...projectsFor(projects, query, important, focus), selectedProject,
      notes: '本周按本地周一开始，计时以实练为准，命中率仅按有准确命中数的轮次加权。仅同一条件下的有效测评可比较。近期最多20轮、10份计划、25份清单（每份最多30项，共240项）、5条自评。未测或缺失为 null。目录仅用于推荐。',
    };
  }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
    catch { return fallback; }
  }
  async function snapshot(focus) {
    const view = window.__aimCoach.snapshot() || await window.__aimCoach.read();
    const { cards } = await window.__aimDesktop.sceneLibrary('workshop');
    const projects = [];
    for (const card of cards) {
      for (const v of card.versions) projects.push({
        ...(v.source === 'target' ? card.publicItem : {}), ...v, title: v.source === 'target' && card.publicItem ? card.publicItem.title : v.name,
        playable: v.source === 'target' || !window.__aimLobby?.ready() || !!document.querySelector('.al-wk-card[data-share-code="' + v.code + '"] .al-wk-split-go'),
        category: v.category || (v.mapId ? 'map' : 'arena'),
      });
      if (card.publicItem && !card.versions.some(v => v.source === 'target')) {
        const item = card.publicItem;
        projects.push({ ...item, source: 'ishoutu', playable: false, seconds: item.facts?.duration,
          weapon: item.facts?.weapon, scoring: item.facts?.scoring });
      }
    }
    const inputs = { data: read('personal-coach-v1', {}), view, hours: window.__aimHours?.get(), projects,
      runs: read('al-workshop-runs-v1', []), lists: read('es-playlists-v1', []) };
    return query => buildCoachContext({ ...inputs, query, focus });
  }
  return { buildCoachContext, snapshot };
});
