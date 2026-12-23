(() => {
  if (window.__aimCoach || !window.__aimDesktop?.coachAssessment) return;
  const key = 'personal-coach-v1';
  const zh = !window.__aimLang?.code || window.__aimLang.code === 'zh';
  const L = (cn, en) => zh ? cn : en;
  const names = zh ? { placement: '定位与首发', tracking: '跟枪与切换', duel: '守点对枪', preaim: '预瞄', movement: '移动与射击' }
    : { placement: 'First-shot placement', tracking: 'Tracking and switching', duel: 'Angle holding', preaim: 'Pre-aim', movement: 'Movement and firing' };
  const maps = zh ? { placement: '隐世修所 · C 长廊', duel: '日落之城 · 中路下方' }
    : { placement: 'Haven · C Long', duel: 'Sunset · Lower Mid' };
  const end = zh ? { died: '阵亡', time: '到时', cleared: '清场' } : { died: 'Eliminated', time: 'Time up', cleared: 'Cleared' };
  const pct = n => `${n.toFixed(1)}%`;
  const date = n => new Date(n).toLocaleDateString(zh ? 'zh-CN' : 'en-US');
  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function button(label, action, cls) {
    const b = node('button', label, cls);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  const panel = node('dialog');
  panel.id = 'aim-coach';
  panel.setAttribute('aria-label', L('个人教练', "Personal coach"));
  panel.setAttribute('aria-modal', 'true');
  panel.addEventListener('keydown', e => e.stopPropagation());
  const notice = node('div', '', 'warning');
  notice.setAttribute('role', 'status');
  const close = () => panel.close();
  panel.addEventListener('close', () => { if (!panel.open) panel.remove(); });
  let busy = false, view, activePage = 'training', highlight;
  function open(message = '', page = 'training', index) {
    activePage = ['training', 'report', 'match', 'data'].includes(page) ? page : 'training';
    highlight = index === '0' || index === '1' ? Number(index) : null;
    if (!panel.open) {
      document.body.append(panel);
      panel.replaceChildren(button(L('返回大厅', "Back to lobby"), close), notice);
      panel.showModal();
    }
    return run('read', {}, message);
  }
  const snapshot = () => view ? structuredClone(view) : null;
  function openAnalysis(project) {
    if (window.__aimCoachRun) return;
    window.__coachDialogPage.initCoachDialogPage(project?.code ? project : null);
  }
  window.__aimCoach = {
    openAnalysis,
    entry: () => button(L('个人教练', "Personal coach"), () => open(), 'coach-entry'),
    open,
    snapshot,
    async read() {
      const error = await run('read');
      if (error) throw new Error(error);
      return snapshot();
    },
    async action(type, extra = {}) {
      if (!['start', 'resume', 'plan', 'launch'].includes(type)) throw new Error('请在教练详情中完成此操作。');
      const args = type === 'start' ? { retest: extra.retest === true } :
        type === 'plan' ? { budgetMin: extra.budgetMin, tired: extra.tired, sceneId: extra.sceneId } :
        type === 'launch' && extra.planId ? { planId: extra.planId, index: extra.index } : {};
      const error = await run(type, args);
      if (error) throw new Error(error);
      return snapshot();
    },
  };

  function dataPanel(recovery = false) {
    const box = node('details', null, 'coach-data');
    box.open = recovery || activePage === 'data';
    const controls = node('div', null, 'plan-actions');
    const status = node('div', '', 'warning');
    status.setAttribute('role', 'status');
    box.append(node('summary', activePage === 'data' ? L('备份与恢复', "Backup and restore") : L('本机数据 · 导出、恢复与删除', "Local data · Export, restore or delete")),
      node('p', L('评估、回合设置、首枪汇总、诊断、计划和对局自评保存在本机，保留至删除或覆盖。导出为明文 JSON。专项成绩和手动保存的逐枪明细请在「枪法专项 → 训练档案」单独管理。', "Assessments, settings, first-shot summaries, plans and notes stay on this PC until replaced or deleted. Export saves plain JSON. Manage aim drills and manually archived shots separately in Aim drills.")),
      node('p', L('删除不影响工坊历史、回放、已导出文件或整机备份。恢复旧备份可能带回这些教练记录。', "Deletion leaves workshop history, replays and exported files intact. Restoring a previous backup can bring these records back.")),
      controls, status);
    const fail = err => { status.textContent = err.message.split('Error: ').at(-1); };
    const picker = node('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.hidden = true;
    box.append(picker);
    function confirmChange(type, raw, text, backup) {
      const confirm = button(type === 'clear' ? L('确认删除教练记录', "Delete coach data") : L('确认覆盖恢复', "Replace and restore"), () => {
        if (box.isConnected) run(type, { backup }, type === 'clear' ? L('已删除本机教练记录。', "Local coach records deleted.") : L('已恢复教练记录。', "Coach data restored."), raw);
      });
      status.replaceChildren(node('p', text), button(L('取消', "Cancel"), () => status.replaceChildren()), confirm);
      confirm.focus();
    }
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = '';
      if (!file || busy) return;
      busy = true;
      try {
        const raw = localStorage.getItem(key);
        if (file.size > 16 * 1024 * 1024) throw new Error(L('备份超过 16 MB，请选择教练单独导出的 JSON。', "Select a coach JSON backup no larger than 16 MB."));
        const backup = (await file.text()).replace(/^\uFEFF/, '');
        const { counts: c } = await window.__aimDesktop.coachAssessment(null, { type: 'preview', backup });
        confirmChange('restore', raw, `${file.name}：${c.assessments} 次评估、${c.rounds} 轮、${c.plans} 份计划、${c.reports} 条自评。恢复将覆盖本机教练记录，不合并。`, backup);
      } catch (err) { fail(err); } finally { busy = false; }
    };
    controls.append(button(L('导出 JSON', "Export JSON"), async () => {
      if (busy) return;
      busy = true;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) throw new Error(L('暂无可导出的记录。', "Nothing to export yet."));
        status.textContent = await window.__aimDesktop.coachExport(raw) ? L('备份已导出。', "Backup exported.") : L('已取消导出。', "Export cancelled.");
      } catch (err) { fail(err); } finally { busy = false; }
    }), button(L('选择备份恢复', "Restore backup"), () => {
      status.replaceChildren();
      picker.click();
    }), button(L('删除本机记录', "Delete local data"), () => {
      const raw = localStorage.getItem(key);
      if (raw === null) { status.textContent = L('暂无可删除的记录。', "No local records to delete."); return; }
      confirmChange('clear', raw, L('本机全部教练记录将被删除，无法撤销。建议先导出。', "All local coach records will be permanently deleted. Export a backup first."));
    }));
    return box;
  }

  function diagnosisPanel(d, map) {
    const box = node('div', null, 'coach-finding');
    if (d.message) {
      box.append(node('b', L('教练观察', "Coach notes")), node('p', d.message));
      return box;
    }
    const { record } = d;
    const confidence = record.confidence === 'medium' ? '中' : '低';
    box.append(node('b', d.title), node('p', record.observation), node('p', record.explanation),
      node('p', `置信度：${confidence} · ${d.basis}`, 'confidence'));
    const details = node('details');
    details.append(node('summary', L('查看依据与适用范围', "See evidence and scope")), node('p', `${map} · ${d.scope}`), node('p', d.threshold));
    for (const row of d.rows) {
      const line = node('div', `${row.label}　${row.hits}/${row.shots} · ${pct(row.value)}${row.flagged ? '　符合' : ''}`);
      line.dataset.roundId = row.id;
      details.append(line);
    }
    details.append(node('p', `其他可能：${d.alternative}`));
    box.append(details, node('p', `验证方法：${record.verify}`));
    return box;
  }

  function firstLine(r) {
    const f = r.first;
    if (!f) return node('p', L('本轮缺少完整的首枪记录。', "First-shot data is incomplete."), 'limit');
    if (!f.total) return node('p', L('本轮没有移动输入归零后的首枪。', "No first shot was recorded after releasing movement."), 'limit');
    return node('p', '输入归零后首枪命中 ' + f.hits + '/' + f.total + '，其中移动中开枪 ' + f.moving +
      ' 次、命中 ' + f.movingHits + ' 次。', 'limit');
  }

  function reviewPanel(review) {
    const box = node('div', null, 'coach-first-review');
    box.append(node('b', L('移动后的第一枪', "First shot after movement")), node('p', review.message));
    if (review.suggestion) {
      box.append(node('p', review.suggestion, 'delta'),
        node('p', '试行提示取自至少 2 轮。目标难度与瞄准节奏也会影响命中，单凭速度无法判断急停质量。', 'limit'));
    }
    return box;
  }

  function card(item) {
    const el = node('article');
    el.append(node('h3', names[item.ability]), node('div', `${maps[item.ability]}  /  v${item.version} · ${item.goal}`));
    const label = item.median == null ? '—' : pct(item.median);
    const stats = node('div', null, 'stats');
    stats.append(node('strong', label), node('span', L(`命中率中位数 · ${item.valid}/3 轮`, `Median accuracy · ${item.valid}/3 rounds`)));
    el.append(stats);
    if (item.valid && item.valid < 3) el.append(node('p', L('样本不足，结果暂定，不计趋势', "Provisional result. More rounds are needed to compare trends."), 'warning'));
    if (!item.valid && item.runs.length && !item.issue) el.append(node('p', L('暂无有效样本', "No valid samples"), 'warning'));
    if (item.range && item.valid > 1) el.append(node('p', L('范围 ', 'Range ') + item.range.map(pct).join(' – ')));
    if (item.issue) el.append(node('p', `${item.issue}，不比较趋势`, 'warning'));
    if (item.delta !== null) {
      const change = `${item.delta > 0 ? '+' : ''}${item.delta.toFixed(1)} 个百分点`;
      el.append(node('p', `${date(view.baselineDate)} 初测 ${pct(item.initial)} → ${date(view.startedAt)} 复测 ${change}`, 'delta'));
      for (const [name, value] of [['初测', item.initial], ['复测', item.median]]) {
        const row = node('div', name, 'bar');
        const meter = node('meter');
        meter.max = 100; meter.value = value; meter.setAttribute('aria-label', name);
        row.append(meter, pct(value)); el.append(row);
      }
    }
    for (const [index, r] of item.runs.entries()) {
      const line = node('details');
      line.dataset.roundId = r.id;
      const counts = `${r.hits ?? '—'}/${r.shots ?? '—'}`;
      line.append(node('summary', `第 ${index + 1} 轮 · ${end[r.end]} · ${counts}　${r.issue || pct(r.value)}`, r.issue ? 'warning' : ''));
      const s = r.snapshot;
      line.append(node('p', s ? `${s.engine} ${s.build} · ${s.weapon} · 限时 ${s.durationSec} 秒 · 灵敏度 ${s.sensitivity} · ${s.resolution}` : L('无完整设置快照', "Settings snapshot unavailable")));
      if (!r.issue) line.append(firstLine(r));
      el.append(line);
    }
    if (item.firstReview) el.append(reviewPanel(item.firstReview));
    el.append(node('p', item.limit, 'limit'));
    if (item.diagnosis) el.append(diagnosisPanel(item.diagnosis, maps[item.ability]));
    return el;
  }

  const paceName = pace => pace === 'slow' ? L('减压', 'Relaxed') : L('标准', 'Standard');
  const time = seconds => seconds == null ? L('未记录', 'Unknown') : Math.floor(seconds / 60) + L(' 分 ', ' min ') + Math.floor(seconds % 60) + L(' 秒', ' sec');
  function drillCard(rec) {
    const { scene, name, goal, record } = rec;
    const art = node('div', null, 'coach-cover');
    const image = node('img');
    image.alt = '';
    image.onerror = () => image.remove();
    image.src = `/aim-maps/${scene.mapId}.cover.webp`;
    const sceneName = zh ? { bonsai: '霓虹町 · A 大道', juliett: '日落之城 · 中路上方' }[scene.mapId] : null;
    art.append(image, node('b', sceneName || name));
    const item = view.items.find(i => i.ability === scene.ability);
    const info = node('div');
    const confidence = record.confidence === 'medium' ? '中' : '低';
    info.append(node('small', L(`本地已审核 · v${scene.version} · ${scene.difficulty === 'easy' ? '简单' : '困难'} · 60 秒`, `Reviewed · v${scene.version} · ${scene.difficulty} · 60 sec`)),
      node('h3', L('优先练习 · ', 'Focus · ') + names[scene.ability]), node('b', L(goal, scene.ability === 'duel' ?
        'Hold one angle. Fire when the enemy enters your crosshair.' : 'Confirm your crosshair is on the target before firing.')),
      node('p', maps[scene.ability] + L(' · 命中率中位数 ', ' · Median accuracy ') + pct(item.median), 'delta'),
      node('p', `${record.observation}置信度：${confidence}。`));
    if (item.firstReview?.suggestion) info.append(node('p', item.firstReview.suggestion, 'delta'));
    const box = node('div', null, 'coach-drill');
    box.append(art, info);
    return box;
  }

  function planPanel(rec, plan) {
    const box = node('section', null, 'coach-plan');
    const buttons = () => node('div', null, 'plan-actions');
    const action = (type, extra) => run(type, { planId: plan.id, index: plan.index, ...extra });
    if (plan) {
      const { runs, closed, skipped, interrupted, rounds, pace } = plan;
      if (closed) box.append(node('h3', L('当次复盘 · ', 'Session review · ') + (plan.name || L('历史练习', 'Previous practice'))), node('b', plan.goal));
      else if (rec.scene) box.append(drillCard(rec));
      else box.append(node('p', rec.message, 'warning'));
      box.append(
        node('p', L(`预算 ${plan.budgetMin} 分钟 · 计划 ${rounds} 轮，含休息 ${time(plan.plannedSec)} · 实练 ${time(plan.playedSec)}`, `${plan.budgetMin} min available · ${rounds} rounds · ${time(plan.plannedSec)} including rest · ${time(plan.playedSec)} trained`)),
        node('p', L(`完成 ${runs.length}/${rounds} 轮 · 跳过 ${skipped} 轮 · 中断 ${interrupted} 次`, `${runs.length}/${rounds} complete · ${skipped} skipped · ${interrupted} interrupted`)));
      for (const r of runs) {
        const result = r.issue || `${pct(r.value)} · ${r.shots < 10 ? L('样本不足', "Too few shots") : r.met ? L('达到练习目标', "Goal met") : L('继续巩固', "Keep practicing")}`;
        box.append(node('div', `第 ${r.slot} 轮 · ${paceName(r.pace)} · ${end[r.end]} · ${time(r.seconds)} · ${r.hits ?? '—'}/${r.shots ?? '—'} 枪 · ${result}`));
        if (!r.issue) {
          const first = firstLine(r);
          first.dataset.roundId = r.id;
          box.append(first);
        }
      }
      if (plan.firstReview) box.append(reviewPanel(plan.firstReview));
      box.append(node('p', L('练习不计入基准趋势。每轮至少 10 枪，减压目标 40%，标准目标 50%（试行）。切换只调整节奏提示与目标，场景难度不变。', "Practice does not change your baseline. Aim for at least 10 shots. Trial goals are 40% relaxed or 50% standard. Pace changes the goal, not the drill difficulty."), 'limit'));
      if (!closed) {
        box.append(node('p', `${paceName(pace)} · Vandal · 每轮限时 60 秒，轮间休息 30 秒。${pace === 'slow' ? '放慢节奏，逐个确认。' : '按正常节奏练习。'}`));
        const controls = buttons();
        if (rec.scene) controls.append(button(L(`进入第 ${plan.index + 1} 轮`, `Start round ${plan.index + 1}`), () => action('launch'), 'primary'));
        controls.append(button(pace === 'normal' ? L('切换减压', "Relax pace") : L('恢复标准', "Standard pace"), () => action('pace')),
          button(L('跳过本轮', "Skip round"), () => action('skip')), button(L('疲劳，结束训练', "End session, feeling tired"), () => action('rest')));
        box.append(controls);
        return box;
      }
      if (runs.length) {
        const feedback = buttons();
        feedback.append(node('span', L('这次能按提示完成动作吗？', "How did this session feel?")));
        for (const [key, text] of [['steady', L('能稳定做到', "Steady")], ['rushed', L('有些仓促', "Rushed")], ['fatigued', L('感到疲劳', "Tired")], ['difficult', L('难度偏高', "Too hard")], ['bored', L('有点枯燥', "Repetitive")]]) {
          const b = button(text, () => action('feedback', { feedback: key }));
          b.setAttribute('aria-pressed', String(key === plan.feedback));
          feedback.append(b);
        }
        box.append(feedback);
      }
    }
    if (!rec?.scene) return box;
    if (plan) box.append(node('h3', L('再次练习', "Practice again")));
    box.append(drillCard(rec));
    const next = view.cycle?.adjustment;
    if (next) box.append(node('p', '建议：' + paceName(next.pace) + ' · 最多 ' + next.cap + ' 轮，按可用时间缩短。'));
    const options = buttons();
    const budget = node('input');
    budget.type = 'number'; budget.min = '1'; budget.max = '1440'; budget.value = String(plan?.budgetMin ?? 5);
    const label = node('label', L('可用分钟 ', 'Minutes available ')); label.append(budget);
    const tired = node('input'); tired.type = 'checkbox'; tired.checked = plan?.feedback === 'fatigued';
    const status = node('label'); status.append(tired, L(' 今天有些累（减压，最多 2 轮）', ' I feel tired (relaxed, up to 2 rounds)'));
    options.append(label, status, button(L('生成计划', "Create plan"), () => run('plan', { budgetMin: budget.valueAsNumber, tired: tired.checked, sceneId: rec.scene.id }), view.lobby.step === 'plan' ? 'primary' : ''));
    box.append(options);
    return box;
  }

  function cyclePanel(c) {
    const box = node('article', null, 'coach-cycle');
    const a = c.adjustment;
    box.append(node('h3', c.due ? L('周期检查 · 建议复测', "Progress check · Retest recommended") : L('周期检查', "Progress check")),
      node('p', `${a.kind} · ${a.reason}`, 'delta'));
    if (c.due) box.append(node('p', c.dueReason, 'warning'));
    if (c.planned) box.append(node('p', `${c.previous ? '上' : '本'}周期已结束计划 · 完成 ${c.completed}/${c.planned} 轮（${pct(c.completed / c.planned * 100)}） · 实练 ${time(c.seconds)}`));
    const history = node('details');
    history.append(node('summary', `基准趋势 · 初测及 ${c.points.length - 1} 次复测`),
      node('p', '按原始初测比较命中率中位数。极差是三轮最高和最低命中率之差，单位为百分点。'));
    for (const [i, point] of c.points.entries()) {
      history.append(node('b', `${date(point.at)} · ${i ? `复测 ${i}` : '初测'}`));
      for (const row of point.items) {
        const change = row.delta == null ? '' : ` · 较初测 ${row.delta > 0 ? '+' : ''}${row.delta.toFixed(1)} 个百分点`;
        const value = row.issue ? `不可比：${row.issue}` : `${pct(row.value)} · 极差 ${row.spread.toFixed(1)}${change}`;
        history.append(node('div', `${names[row.ability]} · ${value}`, row.issue ? 'warning' : ''));
      }
    }
    box.append(history, node('p', '满 7 天或练过 3 次后提醒复测。波动门槛为 20 个百分点（试行）。', 'limit'));
    return box;
  }

  function matchPanel(c) {
    const box = node('article', null, 'coach-match');
    box.append(node('h3', L('对局自评', "Match notes")), node('p', '由你填写，仅用于下局观察，不计入训练成绩。'));
    const goals = { headLine: L('清角前预置头线', "Aim at head height before clearing"), stop: L('第一枪前停稳', "Stop before the first shot"), angle: L('守住一个角度再开火', "Hold a single angle before firing") };
    const levels = { easy: L('轻松', "Easy"), medium: L('一般', "Average"), hard: L('吃力', "Hard") };
    if (c.matches.length) {
      const history = node('details');
      history.append(node('summary', `查看 ${c.matches.length} 条自评`));
      for (const m of [...c.matches].reverse()) {
        history.append(node('div', `${date(m.createdAt)} · ${goals[m.goal]} · ${m.opportunities ? `成功 ${m.successes}/${m.opportunities} 次` : '无机会'} · ${levels[m.difficulty]}`));
      }
      box.append(node('p', c.transfer, 'delta'), history);
    }
    const fields = node('div', null, 'plan-actions');
    function field(title, options) {
      const label = node('label', title + ' ');
      const control = node(options ? 'select' : 'input');
      if (options) {
        for (const [value, text] of Object.entries(options)) control.add(new Option(text, value));
      } else { control.type = 'number'; control.min = '0'; control.step = '1'; }
      label.append(control); fields.append(label);
      return control;
    }
    const goal = field(L('目标', "Goal"), goals);
    goal.value = c.matches.at(-1)?.goal ?? (view.recommendation?.scene?.ability === 'duel' ? 'angle' : 'headLine');
    const opportunities = field(L('机会次数', "Opportunities"));
    const successes = field(L('成功次数', "Successes"));
    const difficulty = field(L('主观难度', "Difficulty"), levels);
    difficulty.value = 'medium';
    fields.append(button(L('保存自评', "Save notes"), () => run('match', { previous: c.previousMatch, goal: goal.value,
      opportunities: opportunities.valueAsNumber, successes: successes.valueAsNumber, difficulty: difficulty.value })));
    box.append(fields);
    return box;
  }

  function comparison() {
    const box = node('article', null, 'coach-comparison');
    const table = node('table');
    table.createCaption().textContent = L('初测与复测对比', 'Baseline and retest');
    const head = table.createTHead().insertRow();
    for (const title of zh ? ['能力', '初测', '复测', '变化（百分点）'] : ['Skill', 'Baseline', 'Retest', 'Change (points)']) {
      const th = node('th', title);
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    const baseline = view.cycle.points[0];
    for (const item of view.items) {
      if (!item.reviewed) continue;
      const initial = baseline.items.find(row => row.ability === item.ability);
      const row = body.insertRow();
      const label = node('th', names[item.ability]);
      label.scope = 'row';
      label.append(node('small', maps[item.ability]));
      row.append(label);
      row.insertCell().textContent = initial?.value == null ? '—' : pct(initial.value);
      row.insertCell().textContent = item.valid === 3 && item.median != null ? pct(item.median) : '—';
      const change = row.insertCell();
      if (item.delta == null) {
        change.textContent = item.issue || initial?.issue || `复测仅 ${item.valid}/3 轮有效`;
        change.className = 'warning';
      } else {
        change.textContent = `${item.delta > 0 ? '+' : ''}${item.delta.toFixed(1)}`;
        if (item.delta !== 0) change.className = item.delta > 0 ? 'delta' : 'warning';
      }
    }
    box.append(table, node('p', '每项取 3 轮有效计分的命中率中位数。只计算同条件下的变化，缺少完整数据时显示「—」。', 'limit'));
    return box;
  }

  function render() {
    const { state, next, last, progress, total, items } = view;
    const ongoing = state === 'active' || state === 'paused';
    const complete = state === 'completed';
    const { step, canRetest } = view.lobby;
    const training = step === 'practice' || step === 'blocked';
    const titles = {
      initial: complete ? L('需要重新初测', "Repeat your baseline") : L('基础能力评估', "Aim assessment"),
      active: view.baselineId ? L('基准复测', "Retest") : L('基准初测', "Baseline assessment"), paused: L('评估已暂停', "Assessment paused"),
      practice: L('继续训练', "Continue training"), blocked: L('练习暂不可用', "Drill unavailable"), plan: L('接下来练什么', "What to practice next"),
      retest: view.cycle?.due ? L('建议进行复测', "Time for a retest") : L('评估已完成', "Assessment complete"),
    };
    const head = node('header', null, 'coach-header');
    const identity = node('div', null, 'coach-identity');
    identity.append(node('strong', L('个人教练', "Personal coach")), node('small', L('训练、评估与复盘', "Training and assessment")));
    const closeButton = button('×', close, 'coach-close');
    closeButton.setAttribute('aria-label', L('返回大厅', "Back to lobby"));
    head.append(identity, closeButton);
    const nav = node('nav', null, 'coach-nav');
    nav.setAttribute('aria-label', L('教练页面', "Coach pages"));
    const tabs = [['training', L('当前训练', "Current training")], ['report', L('评估报告', "Report")], ['match', L('对局自评', "Match notes")], ['data', L('本机数据', "Local data")]];
    for (const [value, label] of tabs) {
      const b = button(label, () => { activePage = value; highlight = null; render(); });
      b.dataset.coachPage = value;
      if (activePage === value) b.setAttribute('aria-current', 'page');
      nav.append(b);
    }
    panel.dataset.page = activePage;
    panel.setAttribute('aria-labelledby', 'coach-page-title');
    const body = node('div', null, 'coach-content');
    const title = node('h2');
    title.id = 'coach-page-title';
    body.append(title);

    const analysis = button(L('进入对话分析', 'AI analysis'), openAnalysis, 'coach-dialog-btn');
    closeButton.before(analysis);
    panel.replaceChildren(head, nav, body);
    const grid = node('div', null, 'cards');
    const review = view.cycle;
    const goReport = () => { activePage = 'report'; render(); };
    const switchTraining = () => { activePage = 'training'; render(); };

    if (activePage === 'data') {
      title.textContent = L('本机数据', "Local data");
      body.append(node('p', L('教练记录保存在本机。向 AI 提问时，可以选择附上训练摘要。', "Coach records stay on this PC. You can attach a training summary when asking AI."), 'coach-page-lead'),
        notice, dataPanel());

      const apiSection = node('section', null, 'api-settings-container');
      body.append(apiSection);
      window.__initAPISettings(apiSection);
    } else if (activePage === 'match') {
      title.textContent = L('对局自评', "Match notes");
      if (review && !training) {
        body.append(node('p', L('把练习目标带进下一场对局。这里只记录你的观察，不计入训练成绩。', "Bring your practice goal into a match. These observations do not affect your training scores."), 'coach-page-lead'), notice, matchPanel(review));
      } else {
        body.append(node('p', training ? L('请先完成或结束当前训练计划，再记录对局观察。', "Finish your current plan before recording match notes.") : L('完成基础评估后，可以记录对局中的动作观察。', "Complete a baseline assessment to record match notes."), 'coach-empty'),
          button(L('返回当前训练', "Back to training"), switchTraining, 'primary'));
      }
    } else if (activePage === 'report') {
      title.textContent = complete ? view.baselineId ? L('复测报告', "Retest report") : L('初测报告', "Baseline report") : L('评估报告', "Report");
      body.append(node('p', L('同一场景、相同设置下比较自己的表现。不同地图的命中率不作横向比较。', "Compare your own results on the same map and settings. Accuracy across different maps is not directly comparable."), 'coach-page-lead'), notice);
      if (progress) {
        if (complete && view.baselineId) body.append(comparison());
        for (const item of items.filter(i => i.reviewed)) grid.append(card(item));
        body.append(grid);
        if (review && view.hasBaseline) body.append(cyclePanel(review));
      } else {
        const empty = node('div', null, 'coach-empty');
        empty.append(node('b', L('还没有评估结果', "No results yet")), node('p', L('每项先熟悉 1 轮，再完成 3 轮计分。结果会显示在这里。', "Each skill has 1 warm-up and 3 scored rounds. Your results will appear here.")));
        body.append(empty, button(L('查看评估安排', "View assessment"), switchTraining, 'primary'));
      }
      const gaps = node('details', null, 'coach-gaps');
      gaps.append(node('summary', L('评估范围与暂不支持的能力', "Assessment scope and limits")));
      for (const item of items.filter(i => !i.reviewed)) {
        const row = node('p');
        row.append(node('b', names[item.ability] + ' · '), item.limit);
        gaps.append(row);
      }
      gaps.append(node('p', '当前报告仅包括定位与首发、守点对枪的按枪命中率。不能据此推断反应时间、预瞄角差、急停质量或实战胜率。'));
      body.append(gaps);
    } else {
      title.textContent = titles[step];
      const count = training ? view.plan.rounds : total;
      const done = training ? view.plan.index : progress;

      const progressRow = node('div', null, 'coach-progress-row');
      progressRow.append(node('span', training ? L('计划进度', "Plan progress") : view.baselineId ? L('复测进度', "Retest progress") : L('初测进度', "Baseline progress")),
        node('b', done + ' / ' + count + L(' 轮', ' rounds')));
      const track = node('div', null, 'track');
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', training ? L('计划进度，含跳过轮次', "Plan progress including skipped rounds") : L('评估进度', "Assessment progress"));
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', String(count));
      track.setAttribute('aria-valuenow', String(done));
      for (let i = 0; i < count; i++) track.append(node('i', '', i < done ? 'done' : i === done && (ongoing || training) ? 'next' : ''));
      const guide = node('div', null, 'coach-lead');
      if (state === 'aborted') guide.append(node('p', L('上次评估已终止，已有记录已保留。', "Your last assessment ended early. Previous records have been kept.")));
      if (step === 'initial') guide.append(node('p', complete ? L('没有收到有效计分结果。请检查报告，重新初测后再复测。', "No valid scored rounds. Check the report and repeat your baseline.") :
        L('先了解自己的定位与首发、守点对枪表现。获得有效成绩后，教练会根据重复出现的问题推荐练习。', "Assess first-shot placement and angle holding. Your coach recommends practice when a pattern repeats across valid rounds.")));
      if (view.cycle?.due && !training && canRetest) guide.append(node('p', L(view.cycle.dueReason + '建议按初测条件复测。', 'Retest under your original settings to compare results.')));
      if (step === 'retest' && view.recommendation?.message) guide.append(node('p', view.recommendation.message));
      body.append(progressRow, track, notice, guide);
      if (ongoing && next) {
        const nextBox = node('div', null, 'coach-up-next');
        nextBox.append(node('small', L('下一轮', "Next round")), node('strong', names[next.ability]),
          node('p', maps[next.ability] + ' · ' + (next.phase === 'warmup' ? L('熟悉操作，不计分', "Warm-up, unscored") : L('计分 ', 'Scored ') + progress % 4 + '/3') + L(' · 60 秒', ' · 60 sec')));
        if (last) nextBox.append(node('p', L('上一轮', "Last round") + (last.phase === 'warmup' ? L('（熟悉）', " (warm-up)") : '') + ' · ' +
          (last.issue || L('命中 ', 'Hits ') + last.hits + ' / ' + last.shots + L(' 枪', ' shots')), last.issue ? 'warning' : ''));
        body.append(nextBox);
      }
      if (complete && (view.plan || view.recommendation.scene)) body.append(planPanel(view.recommendation, view.plan));
      else if (!complete) {
        const scenes = [['placement', 'triad'], ['duel', 'juliett']];
        const list = node('div', null, 'coach-assessment-scenes');
        for (const [i, [id, mapId]] of scenes.entries()) {
          const item = node('article', null, 'coach-assessment-scene');
          if (highlight === i) item.classList.add('is-highlighted');
          const img = node('img');
          img.src = '/local/loading/maps/' + mapId + '.cover.webp';
          img.alt = '';
          const text = node('div');
          const completed = Math.min(4, Math.max(0, progress - i * 4));
          text.append(node('small', '0' + (i + 1) + ' · ' + (completed === 4 ? L('已结束', "Complete") : completed > 0 ? completed + L('/4 轮', '/4 rounds') : L('4 轮', '4 rounds'))),
            node('h3', names[id]), node('p', maps[id]), node('p', L('1 轮熟悉 + 3 轮计分', "1 warm-up + 3 scored rounds"), 'limit'));
          item.append(img, text);
          list.append(item);
        }
        body.append(list);
      }
      const actions = node('footer', null, 'coach-actions');
      if (ongoing && !next) {
        actions.append(button(L('结束旧评估', "End previous assessment"), () => run('abort')));
      } else if (ongoing) {
        if (state === 'active') {
          actions.append(button(next.phase === 'warmup' ? L('进入熟悉轮', "Start warm-up") : L('进入计分轮', "Start scored round"), () => run('launch'), 'primary'),
            button(L('暂停评估', "Pause assessment"), () => run('pause')));
        } else actions.append(button(L('恢复评估', "Resume assessment"), () => run('resume'), 'primary'));
        actions.append(button(L('终止本次', "End assessment"), () => actions.replaceChildren(node('span', L('终止后保留记录，无法续练。', "Your records will be kept. You cannot resume this assessment.")),
          button(L('取消', "Cancel"), render), button(L('确认终止', "Confirm end"), () => run('abort'))), 'coach-danger'));
      } else if (!training) {
        if (canRetest) actions.append(button(L('按初测条件复测', "Retest with baseline settings"), () => run('start', { retest: true }), step === 'retest' ? 'primary' : ''));
        actions.append(button(complete || view.baselineId ? L('重新初测', "Restart assessment") : L('开始初测', "Start assessment"), () => run('start'), canRetest ? '' : 'primary'));
      }
      if (complete || progress) actions.append(button(L('查看评估报告', "View assessment report"), goReport, 'coach-text-action'));
      body.append(actions);
      const native = localStorage.getItem('aim-3d-engine-v1') === 'native' && window.__aimDesktop?.native;
      const info = node('details', null, 'guide');
      info.append(node('summary', L('训练条件与计分说明', "Settings and scoring")),
        node('p', (native ? L('原生', 'Native') : 'Web') + L(' 引擎 · 狂徒 · 每轮限时 60 秒。命中率 = 命中枪数 ÷ 总枪数。', ' engine · Vandal · 60 sec per round. Accuracy is hits divided by shots fired.')),
        node('p', L('请确认灵敏度、准星、分辨率和帧率稳定。复测需保持与初测相同的场景版本、引擎和设置。避免切枪、购买、使用技能、辅助或暂停计时。', "Keep sensitivity, crosshair, resolution and frame rate stable. Retest with the same engine, drill version and settings. Avoid switching weapons, purchases, abilities, aim aids and pausing the timer.")));
      if (!complete) info.append(node('p', L('每项先熟悉 1 轮，再测 3 轮。结算后 5 秒自动进入下一项，也可立即继续或取消倒计时。中途退出需重练本轮。', "Each skill has 1 warm-up and 3 scored rounds. The next round starts after 5 seconds. Continue immediately or cancel the countdown. Leaving early means repeating that round.")));
      if (native && window.__aimNativeRound?.trueStretch) info.append(node('p', L('本次使用 2090×1440 真拉伸。首次使用此比例时请重新初测，后续复测也从真拉伸入口启动。', "True stretch is set to 2090×1440. Start a new baseline if this is your first time with this aspect ratio, then use the same launcher for retests.")));
      body.append(info);
    }
    panel.scrollTop = 0;
    panel.querySelector(activePage === 'training' ? '.primary' : '.coach-nav [aria-current]')?.focus({ preventScroll: true });
  }


  async function run(type, extra = {}, message = '', expected) {
    if (busy) return '教练正在处理上一项操作，请稍候。';
    busy = true;
    try {
      if (['start', 'resume', 'plan', 'launch'].includes(type) && window.__aimPlaylist?.live) {
        throw new Error(L('请先结束训练清单，再开始教练训练。', 'Finish your playlist before starting a coach session.'));
      }
      if (type === 'launch' && !window.__aimLobby?.ready()) {
        throw new Error('请先结束训练列表并返回大厅');
      }
      const raw = localStorage.getItem(key);
      if (expected !== undefined && raw !== expected) throw new Error('本地记录已变化，请重新打开');
      const data = await window.__aimDesktop.coachAssessment(raw, { type, id: view?.id, index: view?.progress,
        engine: localStorage.getItem('aim-3d-engine-v1') === 'native' && window.__aimDesktop?.native ? 'native' : 'web', ...extra });
      if (raw !== localStorage.getItem(key)) throw new Error('本地记录已变化，请重新打开');
      if (type === 'clear') localStorage.removeItem(key);
      else if (type !== 'read' && (type !== 'launch' || extra.planId)) localStorage.setItem(key, data.raw);
      view = data.view;
      if (['start', 'resume', 'pause'].includes(type)) activePage = 'training';
      window.dispatchEvent(new CustomEvent('aim-coach-updated', { detail: { type } }));
      notice.textContent = type === 'match' ? L('对局自评已保存，仅在本机可见。', "Match notes saved on this PC.") : message;
      if (data.launch) launch(data.launch);
      else if (panel.open) render();
      return '';
    } catch (err) {
      const error = type === 'read' ? '无法读取教练记录，原记录已保留。可选择有效备份恢复。' :
        err.name === 'QuotaExceededError' ? '本地空间不足，原记录已保留。请先导出备份。' :
          `未保存本次操作：${err.message.split('Error: ').at(-1)}`;
      if (type === 'read') {
        const recovery = node('div', null, 'coach-content');
        recovery.append(button(L('返回大厅', "Back to lobby"), close), node('h2', L('恢复本机记录', "Recover local records")), notice, dataPanel(true));
        panel.replaceChildren(recovery);
      }
      notice.textContent = error;
      notice.scrollIntoView({ block: 'nearest' });
      return error;
    } finally { busy = false; }
  }

  function motionSummary({ still, stillHits, moving, movingHits, firstShots }) {
    const rate = (hits, shots) => shots ? hits + '/' + shots : '未开枪';
    const box = node('div', null, 'coach-motion');
    box.append(node('b', '开枪时的水平移动 · 命中/枪数'),
      node('span', '速度为零 ' + rate(stillHits, still)),
      node('span', '移动中 ' + rate(movingHits, moving)));
    if (firstShots) box.append(node('span', `移动输入归零后，${firstShots.releases} 次首枪中有 ${firstShots.rolling} 次仍在移动`));
    box.title = '按开枪所在模拟帧的水平速度分组。输入归零后只计再次移动前的第一枪。无法判断实际松键时机或射击精度是否已恢复。';
    return box;
  }

  function resultStep(planId) {
    if (planId) return view.plan.closed ? { label: L('查看复盘', "Review session") } :
      { label: L('下一项', "Next"), detail: `练习 ${view.plan.index + 1}/${view.plan.rounds}`, next: { planId, index: view.plan.index } };
    if (view.next) return { label: L('下一项', "Next"), next: {},
      detail: `${maps[view.next.ability]} · ${view.next.phase === 'warmup' ? L('熟悉轮', "Warm-up") : `计分 ${view.progress % 4}/3`}` };
    if (!view.lobby.canRetest) return { label: L('查看报告', "View report") };
    return view.baselineId ? { label: L('查看对比表', "View comparison") } : { label: L('进入复测', "Start retest"), retest: true };
  }

  // Keep the assessment token and save checks on the same path as manual progression.
  function countdown(actions, control, saved) {
    const cancel = button(L('取消倒计时', "Cancel countdown"), stop, 'coach-cancel');
    const title = control.firstChild;
    const until = performance.now() + 5000;
    const listeners = new AbortController();
    const options = { signal: listeners.signal, capture: true };
    function stop() {
      listeners.abort();
      cancel.remove();
      title.textContent = L('下一项', "Next");
    }
    function tick() {
      if (listeners.signal.aborted) return;
      if (!control.isConnected || !actions.isConnected || document.hidden || window.__aimPlaylist?.live ||
          window.__aimWatchedRound || localStorage.getItem(key) !== saved) return stop();
      const seconds = Math.ceil((until - performance.now()) / 1000);
      if (seconds <= 0) {
        stop();
        control.click();
      } else {
        const text = '下一项 · ' + seconds + ' 秒后自动进入';
        if (title.textContent !== text) title.textContent = text;
      }
    }
    control.after(cancel);
    actions.addEventListener('click', stop, options);
    window.addEventListener('blur', stop, { signal: listeners.signal });
    document.addEventListener('visibilitychange', stop, options);
    if (document.querySelector('#aim-round-evidence[open]')) stop();
    else tick();
    return { tick, stop };
  }

  function launch({ token, scene, index, id, planId }) {
    const lobby = window.__aimLobby;
    if (!lobby?.ready() || window.__aimPlaylist?.live) throw new Error('请先结束训练列表并返回大厅');
    let raw, seen = false, bound = false, saving, step, advance, control, resultActions, auto, motion;
    const start = Date.now();
    const matches = record => record?.shareCode === scene.shareCode && record.sceneHash === scene.sceneHash;
    const current = {
      get nativeToken() { return bound ? token : undefined; },
      bindScene(brief) {
        if (bound || brief?.source !== 'workshop' || !matches(brief.workshop)) return;
        bound = true;
        return token;
      },
      capture(record, counters, launchToken) {
        if (bound && launchToken === token && matches(record) && (counters.native || counters.coach) && !window.__aimWatchedRound) {
          raw = { id: record.id, seconds: counters.duration, hits: counters.hits, shots: counters.shots,
            engine: counters.native ? 'native' : 'web',
            evidence: counters.native ? undefined : { ...counters.coach, rows: undefined, durationSec: counters.configuredDuration } };
        }
        return record;
      },
      settle(record, state, source, eligible) {
        if (saving || !raw || raw.id !== record.id || !matches(record) || source !== 'workshop' || window.__aimWatchedRound) return;
        try {
          const settings = { sensitivity: state.sensitivity?.value, crosshair: JSON.stringify(state.crosshair?.value ?? undefined),
            display: JSON.stringify(state.displaySettings?.value ?? undefined), resolution: `${innerWidth}×${innerHeight} @${devicePixelRatio}`,
            stable: state.settingsDirty?.value === false };
          if (raw.engine === 'native') settings.display = JSON.stringify([settings.display, localStorage.getItem('aim-native-video-v1')]);
          saving = run('finish', { token, id, index, planId, result: { ...raw, settings, source, eligible, watched: false,
            end: record.end, shareCode: record.shareCode, sceneHash: record.sceneHash } });
          saving.then(error => {
            if (!error) step = { ...resultStep(planId), motion: view.motion, saved: localStorage.getItem(key) };
          });
          delete window.__aimCoachRun;
        } catch { saving = Promise.resolve('设置读取失败，请重练本轮'); }
      },
    };
    window.__aimCoachRun = current;
    close();
    if (!lobby.start(scene.shareCode)) {
      delete window.__aimCoachRun;
      setTimeout(() => open('大厅未找到训练场景，请确认已显示该场景'), 0);
      return;
    }
    const timer = setInterval(async () => {
      const playing = document.body.classList.contains('al-training-active');
      seen ||= playing;
      const actions = document.querySelector('.al-result-overlay .al-run-actions');
      if (actions && step && !control && !window.__aimPlaylist?.live) {
        const again = actions.querySelector('.al-primary-btn');
        const back = actions.querySelector('.al-secondary-btn');
        if (again && back) {
          resultActions = actions;
          control = button(step.label, () => {
            if (advance || busy || back.disabled || !back.isConnected || window.__aimPlaylist?.live) return;
            advance = step;
            control.disabled = true;
            back.click();
          }, 'coach-next');
          if (step.detail) control.append(node('small', step.detail));
          again.after(control);
          if (step.motion) {
            motion = motionSummary(step.motion);
            again.before(motion);
          }
          if (!planId && step.next) auto = countdown(actions, control, step.saved);
        }
      }
      // The game's own replay is a free round. Never attach this result's shortcut to its successor.
      if (resultActions && resultActions !== actions) {
        auto?.stop();
        control.remove();
        motion?.remove();
      } else auto?.tick();
      if (actions) return;
      if (playing || !lobby.ready() || (!seen && !saving && Date.now() - start < 30000)) return;
      clearInterval(timer);
      if (window.__aimCoachRun === current) delete window.__aimCoachRun;
      const error = saving ? await saving : '没有收到匹配的完整结算，本轮未计入，请重练';
      if (error || !advance || !(advance.next || advance.retest)) {
        window.__aimCoachHome?.afterRound();
        const page = !error && !planId && view?.state === 'completed' ? 'report' : 'training';
        return open(error, page);
      }
      // Always launch through the coach session, even when the map stays the same.
      if (advance.retest) {
        const failed = await run('start', { retest: true }, '', advance.saved);
        if (failed) return open(failed);
        advance.saved = localStorage.getItem(key);
      }
      const failed = await run('launch', advance.next, '', advance.saved);
      if (failed) open(failed);
    }, 180);
  }
})();
