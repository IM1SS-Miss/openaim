(() => {
  'use strict';
  const { el, button, L, message } = window.__coachingUI;
  const { snapshot } = window.__coachDialogPageIntegration;
  const pct = val => Number.isFinite(val) ? val.toFixed(1) + '%' : '—';
  const duration = seconds => !seconds ? '—' : (seconds < 60 ? seconds + L(' 秒','s') : Math.floor(seconds/60) + L(' 分','m') + (seconds % 60 ? ' ' + seconds % 60 + L(' 秒','s') : ''));
  const en = { placement: 'First-shot placement', tracking: 'Tracking', duel: 'Angle holding', preaim: 'Pre-aim', movement: 'Movement' };
  function render(box, data) {
    const { week, abilities, recent, plans, playlists, projectCoverage } = data;
    const stats = el('div', 'cd-stats');
    const weekTitle = el('div', 'cd-section-title');
    weekTitle.append(el('h3', '', L('本周概览', 'This week')), el('small', '', week.from.slice(5) + ' — ' + week.through.slice(5)));
    for (const [label, value, detail] of [
      [L('实练时长', 'Time trained'), duration(week.seconds), L('不含计划休息时间', 'Excludes plan breaks')],
      [L('命中率', 'Accuracy'), pct(week.accuracy), week.shots ? week.hits + ' / ' + week.shots + L(' 发', ' shots') : L('暂无精确枪数', 'No exact shot counts')],
      [L('完成计划', 'Plans completed'), week.plansCompleted, L('所有轮次均完成', 'All rounds completed')],
      [L('连续训练', 'Streak'), week.streak + L(' 天', ' days'), L('本周训练 ', 'Active this week · ') + week.activeDays + L(' 天', ' days')],
    ]) {
      const item = el('div');
      item.append(el('span', '', label), el('strong', '', value), el('small', '', detail));
      stats.append(item);
    }
    const abilitiesBox = el('section', 'cd-section');
    abilitiesBox.append(el('h3', '', L('能力进度', 'Assessment progress')));
    for (const a of abilities) {
      const row = el('div', 'cd-ability');
      const value = a.median !== null ? pct(a.median) : L('未测', 'No data');
      const detail = a.median !== null ? a.valid + L(' 轮', ' rounds') : '';
      row.append(el('span', '', L(a.name, en[a.id])), el('small', '', detail), el('b', '', value));
      if (a.median !== null) {
        const track = el('div', 'cd-track');
        const bar = el('i');
        bar.style.width = a.median + '%';
        track.append(bar); row.append(track);
      } else row.classList.add('cd-unmeasured');
      row.title = a.limit;
      abilitiesBox.append(row);
    }
    abilitiesBox.append(el('small', 'cd-caption', L('显示有效测评轮次的命中率中位数。未测项目不参与推断。', 'Median accuracy of valid assessment rounds. Missing evidence is excluded.')));
    const log = el('section', 'cd-section');
    log.append(el('h3', '', L('近期训练', 'Recent sessions')));
    if (!recent.length) log.append(el('p', 'cd-caption', L('完成一次训练后，这里会显示场景和成绩。', 'Complete a round to see recent results.')));
    for (const r of recent.slice(0,5)) {
      const row = el('div', 'cd-session');
      const detail = el('div');
      detail.append(el('b', '', r.name), el('small', '', r.date + (r.seconds ? ' · ' + duration(Math.round(r.seconds)) : '')));
      row.append(detail, el('span', '', pct(r.accuracy)));
      log.append(row);
    }
    const coverage = el('section', 'cd-section');
    coverage.append(el('h3', '', L('已有训练项目', 'Existing projects')));
    coverage.append(el('p', 'cd-caption', L('本地可练 ', 'Local drills · ') + projectCoverage.local + L(' 项  ·  训练清单 ', '  ·  Playlists ') +
      playlists.length + L(' 份  ·  近期计划 ', '  ·  Recent plans ') + plans.length));
    if (plans[0]) coverage.append(el('p', '', plans[0].name + ' · ' + plans[0].completed + '/' + plans[0].rounds));
    for (const p of playlists.slice(0,3)) coverage.append(el('p', '', p.name + ' · ' + p.size + L(' 项', ' drills')));
    box.replaceChildren(weekTitle, stats, abilitiesBox, log, coverage);
  }
  function initCoachDialogPage(project = null) {
    const old = document.getElementById('coach-dialog-page');
    if (old?.open) return old;
    old?.remove();
    const page = el('dialog', 'coach-dialog-page');
    page.id = 'coach-dialog-page';
    page.setAttribute('aria-label', L('对话分析', 'Training analysis'));
    page.setAttribute('data-aim-no-translate', '');
    const head = el('header', 'cd-head');
    head.append(button(L('‹  返回', '‹  Back'), () => page.close(), 'coach-dialog-close'),
      el('h1', '', L('对话分析', 'Training analysis')), el('span', 'cd-title-note', L('个人教练', 'Personal coach')));
    const layout = el('div', 'cd-layout');
    const aside = el('aside', 'cd-aside');
    const box = el('div', 'cd-analytics', L('正在读取本机训练记录…', 'Loading training records…'));
    box.id = 'analytics-content';
    const chat = el('section', 'cd-chat');
    aside.append(box); layout.append(aside, chat);
    page.append(head, layout);
    page.addEventListener('keydown', e => e.stopPropagation());
    document.body.append(page);
    page.showModal();
    let build, generation = 0;
    async function refresh() {
      const id = ++generation;
      build = null;
      try {
        const next = await snapshot(project);
        if (!page.open || id !== generation) return;
        build = next;
        render(box, build(''));
      } catch (err) {
        if (id !== generation) return;
        box.replaceChildren(el('p', 'cd-error', message(err)), button(L('重试', 'Retry'), refresh));
      }
    }
    async function getContext(query) {
      if (!build) throw Error(L('请等训练记录加载完成，或取消勾选训练摘要。', 'Wait for records to load or turn off the summary.'));
      const data = build(query);
      const advice = await window.__aimDesktop.aimAdvice(query || '今天练什么', true);
      data.aimReference = {
        evidence: advice.evidence, plan: advice.plan?.label,
        cards: advice.matches.map(({ knowledgeId, condition, correction, verificationMetric, citation, confidence, boundary, clip }) =>
          ({ knowledgeId, condition, correction, verificationMetric, boundary, source: citation.title, scope: citation.kind,
            videoExample:clip?.observation, confidence })),
      };
      return data;
    }
    async function preview(query) {
      const dialog = el('dialog', 'cd-preview');
      dialog.setAttribute('data-aim-no-translate', '');
      dialog.setAttribute('aria-label', L('训练摘要预览', 'Training summary preview'));
      const title = el('div', 'cd-section-title');
      title.append(el('h3', '', L('训练摘要预览', 'Training summary preview')), button(L('返回', 'Back'), () => dialog.close()));
      dialog.append(title, el('p', 'cd-caption', L('下方是随当前问题附带的数据。最近 8 轮问答也会发送，不含密钥和完整存档。', 'The data below will accompany your question and up to 8 previous exchanges. No API key or full save is included.')));
      try { dialog.append(el('pre', '', JSON.stringify(await getContext(query), null, 2))); }
      catch (err) { dialog.append(el('p', 'cd-error', message(err))); }
      dialog.addEventListener('keydown', e => e.stopPropagation());
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      document.body.append(dialog); dialog.showModal();
    }
    const conversation = window.__coachChat(chat, getContext, preview, project);
    const reload = button(L('刷新数据', 'Refresh'), refresh, 'cd-refresh');
    head.append(reload);
    const updated = e => { if (e.detail?.type !== 'read') refresh(); };
    window.addEventListener('aim-coach-updated', updated);
    window.addEventListener('aim-local-result', refresh);
    window.addEventListener('aim-workshop-catalog-updated', refresh);
    page.addEventListener('close', () => {
      conversation.dispose();
      window.removeEventListener('aim-coach-updated', updated);
      window.removeEventListener('aim-local-result', refresh);
      window.removeEventListener('aim-workshop-catalog-updated', refresh);
      page.remove();
    }, { once: true });
    refresh();
    conversation.focus();
    return page;
  }
  window.__coachDialogPage = { initCoachDialogPage };
})();
