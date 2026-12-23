/* The coach is a peer of free training. Keep the game's cards mounted so every
   launch, including a coach launch, still uses the existing scene and engine. */
(() => {
  'use strict';
  const coach = window.__aimCoach;
  const model = window.__aimCoachHomeModel;
  if (!coach || !model || !window.__aimLobby || window.__aimCoachHome) return;

  const zh = window.__aimLang?.code === 'zh';
  const L = (cn, en) => zh ? cn : en;
  const ability = id => id === 'duel' ? L('守点对枪', 'Angle holding') : L('定位与首发', 'First-shot placement');
  const mapInfo = {
    triad: [L('隐世修所', 'Haven'), L('C 长廊', 'C Long'), 'HAVEN'],
    juliett: [L('日落之城', 'Sunset'), L('中路下方', 'Lower Mid'), 'SUNSET'],
    bonsai: [L('霓虹町', 'Split'), L('A 大道', 'A Main'), 'SPLIT'],
  };
  const art = id => '/local/loading/maps/' + (Object.hasOwn(mapInfo, id) ? id : 'triad') + '.cover.webp';
  const loc = (id, practice) => {
    const [name, spot] = mapInfo[id] || mapInfo.triad;
    return name + ' · ' + (id === 'juliett' && practice ? L('中路上方', 'Top Mid') : spot);
  };
  const icons = {
    chat: 'M4 4h16v12h-9l-6 4v-4H4ZM8 9h8M8 12h5',
    arrow: 'M4 12h15M13 5l7 7-7 7',
    upRight: 'M5 19 19 5M6 5h13v13',
    chevron: 'm9 5 7 7-7 7',
    left: 'm15 5-7 7 7 7',
    clock: 'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 7v5l3.5 2',
    target: 'M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0M2 12h5m10 0h5M12 2v5m0 10v5M12 11v2m-1-1h2',
    play: 'M6 3.5 20 12 6 20.5Z',
    plan: 'M5 5h1m4 0h10M5 12h1m4 0h10M5 19h1m4 0h7',
    week: 'M3 20h18M5 16v-5m7 5V4m7 12V8',
    calendar: 'M4 5h16v16H4zM8 3v5m8-5v5M4 11h16M8 15h1m3 0h1m3 0h1',
    layers: 'm12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
    info: 'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 11v5m0-9v.5',
    map: 'm3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6-14v16',
    history: 'M3 12a9 9 0 1 1 2 6m-2-6V6m0 6h5m4-5v5l3 2',
    check: 'm4 12 5 5 11-11',
    close: 'm6 6 12 12M18 6 6 18',
    pause: 'M8 5v14m8-14v14',
    list: 'M3 5h17M3 12h10M3 19h8m5-6 6 4-6 4z',
    folder: 'M2 6V4h8l2 3h10v12H2zM2 10h20',
    book: 'M5 3h14v18l-7-5-7 5Z',
    point: 'M19 10c0 4-7 11-7 11s-7-7-7-11a7 7 0 1 1 14 0Zm-5 0a2 2 0 1 0-4 0 2 2 0 1 0 4 0Z',
  };
  const svg = (name, className = '') => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'ov-glyph ' + className);
    s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', icons[name]);
    if (name === 'play') p.setAttribute('fill', 'currentColor');
    s.append(p);
    return s;
  };
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, text, action, icon) {
    const b = el('button', cls);
    b.type = 'button';
    b.dataset.ov = action;
    if (icon) b.append(svg(icon));
    if (text) b.append(el('span', '', text));
    return b;
  }
  const num = n => String(n).padStart(2, '0');
  const pct = value => value === null ? '—' : value.toFixed(1) + '%';
  const minutes = s => s > 0 && s < 60 ? '<1' : String(Math.round(s / 60));
  const roundText = n => L(n + ' 轮', n + (n === 1 ? ' round' : ' rounds'));
  const budgetText = s => Math.floor(s / 60) + L(' 分', ' min') + (s % 60 ? ' ' + s % 60 + L(' 秒', ' sec') : '');
  const take = btn('ov-coach-tab', L('个人教练', 'Coach'), 'home');
  const chat = btn('ov-analysis-tab', L('对话分析', 'AI analysis'), 'analysis', 'chat');
  chat.setAttribute('data-aim-no-translate', '');
  chat.setAttribute('aria-label', L('对话分析', 'AI analysis'));
  chat.title = L('对话分析', 'AI analysis');
  chat.addEventListener('click', () => coach.openAnalysis());
  take.setAttribute('data-aim-no-translate', '');
  const home = el('section', 'ov-home');
  home.id = 'ov-coach-home';
  home.setAttribute('aria-label', L('个人教练', 'Personal coach'));
  home.setAttribute('data-aim-no-translate', '');
  take.setAttribute('aria-controls', home.id);
  const container = el('div', 'ov-home-inner');
  const hero = el('div', 'ov-hero');
  const artlayer = el('div', 'ov-hero-art');
  const sky = el('div', 'ov-landscape');
  const player = el('img', 'ov-player');
  player.src = '/local/coach/jett.webp';
  player.draggable = false;
  player.alt = '';
  artlayer.setAttribute('aria-hidden', 'true');
  artlayer.append(sky, el('div', 'ov-mark'), player, el('div', 'ov-scrim'));
  const briefing = el('div', 'ov-brief');
  const stamp = el('div', 'ov-location');
  hero.append(artlayer, briefing, stamp);
  const content = el('div', 'ov-overview');
  const schedule = el('section', 'ov-schedule');
  const week = el('section', 'ov-week');
  const shortcuts = el('nav', 'ov-shortcuts');
  shortcuts.setAttribute('aria-label', L('快捷入口', 'Shortcuts'));
  const error = el('div', 'ov-error');
  error.setAttribute('role', 'alert');
  content.append(schedule, week);
  container.append(hero, error, content, shortcuts);
  home.append(container);

  let root, trainingTab, view, acting = false, loadError = false, reading = false;
  let initialized = false, wantHome = false;
  const html = document.documentElement;
  const lobby = window.__aimLobby;
  const active = () => home.isConnected && !home.hidden && !!root?.isConnected;
  function leave() {
    wantHome = false;
    home.hidden = true;
    html.classList.remove('ov-home-open');
    take.removeAttribute('aria-current');
    if (root) root.inert = false;
    if (trainingTab?.classList.contains('is-active')) trainingTab.setAttribute('aria-current', 'page');
  }
  function enter(refreshData = true) {
    if (!root?.isConnected || !trainingTab?.classList.contains('is-active')) return;
    wantHome = false;
    lobby.closeMenus?.();
    home.hidden = false;
    root.inert = true;
    html.classList.add('ov-home-open');
    take.setAttribute('aria-current', 'page');
    trainingTab.removeAttribute('aria-current');
    if (view) render();
    if (refreshData) refresh();
  }
  function requestHome() {
    wantHome = true;
    trainingTab?.click();
    if (root?.isConnected && trainingTab?.classList.contains('is-active')) enter();
  }
  take.addEventListener('click', requestHome);
  function navigation() {
    const nav = document.querySelector('.hall-topnav .hall-tabs');
    if (!nav || nav.contains(take)) return;
    trainingTab = nav.querySelector('button.hall-tab');
    if (!trainingTab) return;
    html.classList.add('ov-shell');
    trainingTab.setAttribute('data-ov-free', '');
    const label = L('自由训练', 'Free training');
    trainingTab.setAttribute('aria-label', label);
    trainingTab.title = label;
    trainingTab.setAttribute('data-aim-no-translate', '');
    trainingTab.textContent = label;
    nav.prepend(take);
    nav.append(chat);
    nav.addEventListener('click', e => {
      const tab = e.target.closest('.hall-tab');
      if (!tab || tab.classList.contains('es-col-tab')) return;
      if (tab !== trainingTab || !wantHome) leave();
    }, true);
  }
  function mounted(next, direct) {
    navigation();
    if (root === next && !wantHome) return;
    root = next;
    root.before(home);
    const first = !initialized;
    initialized = true;
    if (wantHome) { enter(); return; }
    if (direct || window.__aimPlaylist?.live || location.hash || window.__aimCoachRun) {
      leave();
      return;
    }
    if (first) enter();
    else if (!active()) leave();
  }
  function syncNav() {
    if (document.body.classList.contains('al-training-active')) return;
    if (!take.isConnected) navigation();
    if (trainingTab?.isConnected && trainingTab.textContent !== trainingTab.title) trainingTab.textContent = trainingTab.title;
    if (active()) {
      const overlay = !!document.querySelector('.es-col');
      if (overlay) take.removeAttribute('aria-current');
      else if (!take.hasAttribute('aria-current')) take.setAttribute('aria-current', 'page');
    }
    if (!root?.isConnected && html.classList.contains('ov-home-open')) leave();
    if (wantHome && root?.isConnected && trainingTab?.classList.contains('is-active')) enter();
  }
  function afterRound() {
    view = coach.snapshot();
    if (root?.isConnected && trainingTab?.classList.contains('is-active')) enter(false);
    else requestHome();
  }
  window.__aimCoachHome = { mounted, leave, afterRound };
  home.hidden = true;
  navigation();
  window.__aimWatchPage(syncNav, { childList: true, subtree: true });
  async function refresh() {
    if (reading || acting || window.__aimCoachRun) return;
    reading = true;
    home.setAttribute('aria-busy', 'true');
    if (active()) briefing.querySelector('.ov-main')?.setAttribute('disabled', '');
    try {
      view = await coach.read();
      loadError = false;
      error.textContent = '';
    } catch (err) {
      loadError = true;
      error.textContent = err.message;
    } finally {
      reading = false;
      home.removeAttribute('aria-busy');
      if (active()) render();
    }
  }
  window.addEventListener('aim-coach-updated', e => {
    if (reading || acting || e.detail.type === 'launch') return;
    view = coach.snapshot();
    loadError = false;
    error.textContent = '';
    if (active()) render();
  });
  window.addEventListener('storage', e => { if (active() && e.key === 'personal-coach-v1') refresh(); });
  window.addEventListener('aim-local-result', () => { if (active()) renderWeek(); });
  window.addEventListener('focus', () => {
    if (active() && !document.querySelector('dialog[open]') && !window.__aimCoachRun) renderWeek();
  });

  function words(t) {
    const current = view?.next;
    const stage = current?.phase === 'warmup' ? L('熟悉轮', 'Warm-up') : L('计分轮', 'Scored round');
    const label = L('第 ' + (t.progress + 1) + ' 轮', 'Round ' + (t.progress + 1));
    const plan = view?.plan, rec = view?.recommendation;
    const taskName = ability(rec?.scene?.ability);
    const recommendation = zh ? rec?.goal : rec?.scene?.ability === 'duel' ?
      'Hold a single angle and fire when the target enters your crosshair.' :
      'Confirm your crosshair is on the next target before firing.';
    const assess = view?.baselineId ? L('基准复测', 'Retest') : L('基础评估', 'Assessment');
    if (loadError) return [L('本机记录', 'Local data'), L('教练记录暂不可用', 'Coach unavailable'),
      L('原始记录已保留。请检查备份，或先进行自由训练。', 'Your records are intact. Check your backup or try free training.'), L('管理记录', 'Manage data')];
    switch (t.kind) {
      case 'loading': return ['', L('正在读取训练记录', 'Reading your progress'), '', ''];
      case 'active':
      case 'paused': return [assess + '  /  ' + label, current ? ability(current.ability) : L('评估已更新', 'Assessment updated'),
        current ? loc(t.map) + '  ·  ' + stage + '  ·  ' + L('全程使用狂徒，保持设置不变。', 'Use the Vandal and keep your settings unchanged.') : L('请先结束旧评估。', 'End your previous assessment first.'),
        !current ? L('查看详情', 'See details') : t.kind === 'paused' ? L('恢复评估', 'Resume assessment') : L('进入' + stage, 'Start round')];
      case 'plan': return [L('教练推荐', 'Coach recommendation'), taskName, recommendation,
        plan?.closed ? L('再练一次', 'Train again') : L('制定计划', 'Build a plan')];
      case 'practice': return [L('专项练习', 'Practice') + '  /  ' + label, taskName, recommendation,
        L('进入第 ' + (plan.index + 1) + ' 轮', 'Start round ' + (plan.index + 1))];
      case 'blocked': return [L('训练计划', 'Training plan'), L('练习场景不可用', 'Drill unavailable'),
        L(rec.message, 'Restore the original drill settings or manage the remaining rounds.'), L('管理计划', 'Manage plan')];
      case 'retest': return [L('周期检查', 'Progress review'), view.cycle?.due ? L('进行一次复测', 'Time for a retest') : L('查看评估结果', 'Review your results'),
        view.cycle?.due ? L(view.cycle.dueReason + '保持原设置，看看这段时间的变化。', 'Use the same settings to compare with your baseline.') :
        L(rec?.message || '按初测条件重新评估，比较两次表现。', 'Review your results or repeat the assessment under the same conditions.'),
        L('开始复测', 'Start retest')];
      default: return [L('个人教练', 'Personal coach'), view?.state === 'completed' ? L('重新评估基础能力', 'Repeat your assessment') : L('基础能力评估', 'Aim assessment'),
        view?.state === 'completed' ? L('上次没有有效计分轮，请先检查报告中的原因。', 'No valid scores yet. Check your report before trying again.') :
        L('测一测定位与首发、守点对枪，找到接下来要练的重点。', 'Test your first shot and angle holding to find what to practice next.'),
        view?.state === 'aborted' || view?.state === 'completed' ? L('重新初测', 'Restart assessment') : L('开始初测', 'Start assessment')];
    }
  }
  function renderHero(t) {
    const [over, title, copy, cta] = words(t);
    const line = el('div', 'ov-eyebrow', over);
    const headline = el('h1', '', title);
    const desc = el('p', 'ov-intro', copy);
    const facts = el('div', 'ov-facts');
    const actions = el('div', 'ov-actions');
    const add = (name, text) => { const bit = el('span'); bit.append(svg(name), text); facts.append(bit); };
    if (!loadError && view) {
      if (t.kind === 'plan') add('point', loc(t.map, true));
      else if (t.kind === 'practice' || t.kind === 'blocked') add('target', L('已完成 ', 'Completed ') + t.completed + ' / ' + t.total);
      else if (t.kind === 'active' || t.kind === 'paused') add('target', L('进度 ', 'Progress ') + t.progress + ' / ' + t.total);
      else add('target', L('2 项 · 8 轮', '2 skills · 8 rounds'));
      add('clock', L('每轮 60 秒', '60 sec per round'));
      const gun = el('span', 'ov-weapon');
      const weapon = el('img');
      weapon.src = '/local/equipment-icons/vandal.png';
      weapon.alt = '';
      gun.append(weapon, L('狂徒', 'Vandal'));
      facts.append(gun);
    }
    if (cta) {
      const action = loadError ? 'details' : t.action;
      const b = btn('ov-main', cta, action, action === 'details' ? 'folder' : action === 'plan' ? 'plan' : 'play');
      b.disabled = acting || !!window.__aimPlaylist?.live;
      if (window.__aimPlaylist?.live) {
        b.title = L('请先结束当前训练清单。', 'Finish the current playlist first.');
        actions.append(btn('ov-main', L('返回训练清单', 'Return to playlist'), 'lists', 'list'));
      } else actions.append(b);
      if (action !== 'details') {
        const detail = t.kind === 'initial' && view?.state !== 'completed' ? L('评估说明', 'How it works') :
          ['practice','active','paused'].includes(t.kind) ? L('管理训练', 'Manage training') : L('查看报告', 'View report');
        if (view.plan?.closed) actions.append(btn('ov-ghost', L('查看复盘', 'Review session'), 'recap', 'history'));
        else actions.append(btn('ov-ghost', detail, 'details', 'info'));
      } else actions.append(btn('ov-ghost', L('自由训练', 'Free training'), 'free', 'map'));
    }
    briefing.replaceChildren(line, headline, desc, facts, actions);
    if (view?.plan?.closed && !loadError) {
      const p = view.plan;
      const duration = p.playedSec == null ? L('时长未记录', 'Time unavailable') : budgetText(Math.round(p.playedSec));
      const recap = el('p', 'ov-recap', L('上次练习 · 完成 ' + p.runs.length + '/' + p.rounds + ' 轮 · 跳过 ' + p.skipped + ' 轮 · 实练 ' + duration,
        'Last session · ' + p.runs.length + '/' + p.rounds + ' complete · ' + p.skipped + ' skipped · ' + duration));
      briefing.append(recap);
    }
    const map = t.map || 'triad';
    sky.style.backgroundImage = 'url("' + art(map) + '")';
    stamp.replaceChildren(svg('point'), el('span', '', mapInfo[map]?.[2] || 'HAVEN'));
  }

  function header(text, action, caption) {
    const box = el('header', 'ov-section-title');
    box.append(el('h2', '', text));
    if (action) {
      const link = btn('ov-link', caption, action);
      link.append(svg('chevron'));
      box.append(link);
    }
    return box;
  }
  function scheduleRow(item, idx, caption, note) {
    const b = btn('ov-routine is-' + item.status, null, 'preview');
    b.dataset.index = String(idx);
    const tile = el('div', 'ov-thumb');
    tile.style.backgroundImage = 'url("' + art(item.map) + '")';
    const words = el('div', 'ov-task-copy');
    words.append(el('strong', '', caption), el('span', '', note));
    const track = el('span', 'ov-round-progress');
    if (item.status === 'done') track.append(svg('check'), L('已完成', 'Complete'));
    else if (item.status === 'current') track.append(L('进行中', 'In progress'));
    else track.append(roundText(item.total));
    b.append(el('span', 'ov-seq', num(idx + 1)), tile, words, track, svg('chevron'));
    return b;
  }
  function renderSchedule(t) {
    schedule.replaceChildren();
    if (loadError) {
      schedule.append(header(L('训练计划', 'Training plan')), el('p', 'ov-hint', L('读取本地记录后可继续计划。', 'Recover your records to resume.')),
        btn('ov-link', L('重新读取', 'Retry'), 'retry', 'history'));
      return;
    }
    if (!view) return;
    if (t.kind === 'practice' || t.kind === 'blocked') {
      const h = header(L('训练计划', 'Training plan'), 'details', L('管理计划', 'Manage plan'));
      const desc = el('div', 'ov-plan-summary');
      const cover = el('div', 'ov-thumb');
      cover.style.backgroundImage = 'url("' + art(t.map) + '")';
      const title = el('div', 'ov-task-copy');
      const pace = view.plan.pace === 'slow' ? L('减压', 'Relaxed') : L('标准', 'Standard');
      title.append(el('strong', '', zh ? loc(t.map, true) : view.plan.name || ability(view.plan.ability)),
        el('span', '', pace + ' · ' + budgetText(view.plan.plannedSec) + L('（含休息）', ' incl. breaks')));
      desc.append(cover, title);
      const rounds = el('div', 'ov-plan-rounds');
      for (const r of model.planRows(view.plan)) {
        const block = el('div', 'ov-round is-' + r.status);
        const status = {
          done: pct(r.run?.value ?? null), skipped: L('已跳过', 'Skipped'), current: L('下一轮', 'Next'),
          pending: L('待训练', 'Waiting'), invalid: L('未计分', 'Unscored'),
        }[r.status];
        block.append(el('span', '', L('第 ' + r.number + ' 轮', 'Round ' + r.number)), el('strong', '', status));
        rounds.append(block);
      }
      schedule.append(h, desc, rounds);
    } else if (t.kind === 'plan' || t.kind === 'retest') {
      const heading = view.baselineId ? L('复测结果', 'Retest results') : L('初测结果', 'Assessment results');
      schedule.append(header(heading, 'details', L('详细报告', 'Full report')));
      model.metrics(view).forEach((i, n) => {
        const row = scheduleRow({ ...i, status: 'assessed' }, n, ability(i.id), loc(i.map) + ' · ' + i.valid + L('/3 轮有效', '/3 valid'));
        row.dataset.ov = 'details';
        row.querySelector('.ov-round-progress').textContent = pct(i.value) + (i.provisional ? '*' : '');
        schedule.append(row);
      });
      if (model.metrics(view).some(i => i.provisional)) schedule.append(el('p', 'ov-note', L('* 样本不足，结果暂定。', '* Provisional, fewer than 3 valid rounds.')));
    } else {
      const h = header(L('训练计划', 'Training plan'));
      h.append(el('span', 'ov-sub', L('每项 1 轮熟悉，3 轮计分', '1 warm-up + 3 scored rounds per skill')));
      schedule.append(h);
      model.assessmentRows(view).forEach((i, n) => schedule.append(scheduleRow(i, n, ability(i.id), loc(i.map))));
    }
  }
  function renderWeek() {
    const data = model.weekActivity(window.__aimHours?.get());
    const h = header(L('本周训练', 'This week'), 'history', L('训练记录', 'History'));
    const metrics = el('div', 'ov-time');
    const total = el('div'), days = el('div');
    total.append(el('strong', '', minutes(data.seconds)), el('span', '', L('分钟', 'min')));
    days.append(el('strong', '', data.activeDays), el('span', '', L('天', 'days trained')));
    metrics.append(total, days);
    const plot = el('div', 'ov-days');
    const names = zh ? ['一', '二', '三', '四', '五', '六', '日'] : ['M','T','W','T','F','S','S'];
    for (const [i, d] of data.days.entries()) {
      const day = el('span', 'ov-day' + (d.today ? ' today' : '') + (d.seconds ? ' trained' : ''));
      const mark = el('span', 'ov-day-dot');
      if (d.seconds) mark.append(svg('check'));
      day.append(mark, el('span', '', names[i]));
      day.title = d.key + (d.future ? '' : ' · ' + budgetText(Math.round(d.seconds)));
      day.setAttribute('aria-label', day.title);
      if (d.today) day.setAttribute('aria-current', 'date');
      plot.append(day);
    }
    const message = data.seconds ? L('已练 ' + data.activeDays + ' 天', data.activeDays + ' training days') :
      L('完成训练后，这里会标记训练日。', 'Finish a round to mark a training day.');
    plot.setAttribute('role', 'group');
    plot.setAttribute('aria-label', message);
    week.replaceChildren(h, metrics, plot);
    if (!data.seconds) week.append(el('p', 'ov-week-empty', message));
  }
  function renderShortcuts() {
    shortcuts.replaceChildren();
    for (const [action, icon, label] of [
      ['free', 'target', L('自由训练', 'Free training')],
      ['lab', 'point', L('枪法专项', 'Aim drills (CN)')],
      ['lists', 'list', L('训练清单', 'Playlists')],
      ['analysis', 'chat', L('对话分析', 'AI analysis')],
      ['scenes', 'layers', L('场景库', 'Scene library')],
    ]) {
      if (action === 'scenes' && !window.__aimScenes) continue;
      const b = btn('ov-shortcut', label, action, icon);
      b.append(svg('upRight'));
      shortcuts.append(b);
    }
  }
  function render() {
    const t = model.task(view);
    home.dataset.step = loadError ? 'error' : t.kind;
    renderHero(t);
    renderSchedule(t);
    renderWeek();
    renderShortcuts();
  }

  function showError(err) {
    error.textContent = err.message || String(err);
    error.scrollIntoView({ block: 'nearest' });
  }
  function buildPlan() {
    const rec = view?.recommendation;
    if (!rec?.scene) return coach.open();
    const prior = document.activeElement;
    const dialog = el('dialog', 'ov-builder');
    dialog.id = 'ov-plan-builder';
    dialog.setAttribute('aria-labelledby', 'ov-plan-title');
    dialog.setAttribute('data-aim-no-translate', '');
    const h = el('header');
    h.append(el('h2', '', L('安排这次练习', 'Plan your practice')));
    h.firstChild.id = 'ov-plan-title';
    const x = btn('ov-close', null, 'close', 'close');
    x.setAttribute('aria-label', L('关闭', 'Close'));
    h.append(x);
    const body = el('div', 'ov-builder-body');
    body.append(el('p', 'ov-hint', L('选择时间和节奏，教练会结合已有记录安排轮次。', 'Choose your time and pace. Your existing assessment determines the drill.')));
    const target = el('div', 'ov-builder-target');
    const pic = el('div', 'ov-thumb');
    pic.style.backgroundImage = 'url("' + art(rec.scene.mapId) + '")';
    const text = el('div', 'ov-task-copy');
    text.append(el('strong', '', ability(rec.scene.ability)), el('span', '', loc(rec.scene.mapId, true)));
    target.append(pic, text);
    const label = el('label', 'ov-field', L('可用时间', 'Time available'));
    const budgets = el('select');
    budgets.setAttribute('aria-label', L('可用时间', 'Time available'));
    for (const val of [1,3,5,6,10]) {
      const opt = el('option', '', val + L(' 分钟', ' minutes'));
      opt.value = String(val);
      opt.selected = val === 5;
      budgets.append(opt);
    }
    label.append(budgets);
    const tiredLabel = el('label', 'ov-tired');
    const tired = el('input');
    tired.type = 'checkbox';
    tired.checked = view.plan?.feedback === 'fatigued';
    tiredLabel.append(tired, L('今天有些累，使用减压节奏', 'I feel tired, use a relaxed pace'));
    const estimate = el('div', 'ov-estimate');
    estimate.setAttribute('aria-live', 'polite');
    const describe = () => {
      const v = model.planEstimate(view, Number(budgets.value), tired.checked);
      estimate.textContent = L('本次安排 ', 'Planned ') + roundText(v.rounds) + ' · ' + budgetText(v.seconds) + L('（含轮间休息）', ' including breaks');
    };
    budgets.addEventListener('change', describe);
    tired.addEventListener('change', describe);
    describe();
    const warning = el('p', 'ov-error');
    warning.setAttribute('role', 'alert');
    const submit = btn('ov-main', L('生成训练计划', 'Create plan'), 'create', 'plan');
    const actions = el('footer');
    actions.append(btn('ov-ghost', L('取消', 'Cancel'), 'close'), submit);
    body.append(target, label, tiredLabel, estimate,
      el('p', 'ov-note', L('每轮限时 60 秒，轮间休息 30 秒。单次最多 4 轮，疲劳时最多 2 轮。练习不计入基准趋势。', '60 seconds per round with 30-second breaks. Up to 4 rounds, or 2 when tired. Practice is separate from your baseline.')), warning);
    dialog.append(h, body, actions);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('cancel', e => { if (acting) e.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); if (prior?.isConnected) prior.focus(); });
    dialog.addEventListener('click', async e => {
      const action = e.target.closest('[data-ov]')?.dataset.ov;
      if (action === 'close' && !acting) dialog.close();
      if (action !== 'create' || acting || !dialog.open) return;
      acting = true;
      submit.disabled = true;
      dialog.setAttribute('aria-busy', 'true');
      try {
        view = await coach.action('plan', { budgetMin: Number(budgets.value), tired: tired.checked, sceneId: rec.scene.id });
        dialog.close();
      } catch (err) { warning.textContent = err.message; }
      finally {
        acting = false;
        submit.disabled = false;
        dialog.removeAttribute('aria-busy');
        if (active()) {
          render();
          if (!dialog.open) briefing.querySelector('.ov-main')?.focus();
        }
      }
    });
    document.body.append(dialog);
    dialog.showModal();
    budgets.focus();
  }

  home.addEventListener('click', async e => {
    const b = e.target.closest('[data-ov]');
    if (!b || b.disabled || acting || reading) return;
    const { ov: action } = b.dataset;
    if (action === 'recap') return coach.open('', 'training');
    if (action === 'details' || action === 'preview') {
      const report = ['retest', 'plan'].includes(model.task(view).kind) ||
        (view?.state === 'completed' && model.task(view).kind === 'initial');
      const page = loadError ? 'data' : report ? 'report' : 'training';
      return coach.open('', page, b.dataset.index);
    }
    if (action === 'retry') return refresh();
    if (action === 'lab') {
      try { await window.__aimDesktop.openAimLab(); } catch (err) { showError(err); }
      return;
    }
    if (action === 'analysis') return coach.openAnalysis();
    if (action === 'scenes') return window.__aimScenes?.open();
    if (action === 'lists') { leave(); window.__aimPlaylist?.open(); return; }
    if (action === 'free') { leave(); lobby.showMaps(); return; }
    if (action === 'history') {
      document.querySelector('.hall-tabs [data-action="tab-pw"]')?.nextElementSibling?.click();
      return;
    }
    if (action === 'plan') return buildPlan();
    const t = model.task(view);
    if (!['start','launch','resume'].includes(action)) return;
    acting = true;
    b.disabled = true;
    home.setAttribute('aria-busy', 'true');
    try {
      if (action === 'launch') {
        // Leave the home before a native window or game loading screen takes over.
        leave();
        view = await coach.action('launch', t.extra || {});
      } else {
        view = await coach.action(action, t.extra || {});
        render();
        await coach.open();
      }
    } catch (err) {
      if (action === 'launch') enter(false);
      showError(err);
    } finally {
      acting = false;
      b.disabled = false;
      home.removeAttribute('aria-busy');
      if (active()) render();
    }
  });
  render();
  // The lobby can already be mounted when the UI batch reaches this script.
  const existing = lobby.root();
  if (existing) mounted(existing, existing.classList.contains('is-fan'));
})();
