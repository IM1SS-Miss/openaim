(() => {
  if (window.__aimCoach || !window.__aimDesktop?.coachAssessment) return;
  const key = 'personal-coach-v1';
  const names = { placement: '定位与首发', tracking: '跟枪与切换', duel: '守点对枪', preaim: '预瞄', movement: '移动与射击' };
  const maps = { placement: 'Haven · C Long', duel: 'Sunset · Lower Mid' };
  const end = { died: '阵亡', time: '到时', cleared: '清场' };
  const pct = n => `${n.toFixed(1)}%`;
  const date = n => new Date(n).toLocaleDateString('zh-CN');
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
  panel.setAttribute('aria-label', '个人教练');
  panel.setAttribute('aria-modal', 'true');
  panel.addEventListener('keydown', e => e.stopPropagation());
  const notice = node('div', '', 'warning');
  notice.setAttribute('role', 'status');
  const close = () => panel.close();
  panel.addEventListener('close', () => { if (!panel.open) panel.remove(); });
  let busy = false, view;
  function open(message = '') {
    if (!panel.open) {
      document.body.append(panel);
      panel.replaceChildren(button('返回大厅', close), notice);
      panel.showModal();
    }
    run('read', {}, message);
  }
  window.__aimCoach = { entry: () => button('个人教练', () => open(), 'coach-entry') };

  function dataPanel(recovery = false) {
    const box = node('details', null, 'coach-data');
    box.open = recovery;
    const controls = node('div', null, 'plan-actions');
    const status = node('div', '', 'warning');
    status.setAttribute('role', 'status');
    box.append(node('summary', '本机数据 · 导出、恢复与删除'),
      node('p', '评估、回合设置、首枪汇总、诊断、计划和对局自评仅保存在本机，保留至删除或覆盖。导出为明文 JSON。逐枪明细仅在结算时可见。'),
      node('p', '删除不影响工坊历史、回放、已导出文件或整机备份。恢复旧备份可能带回这些教练记录。'),
      controls, status);
    const fail = err => { status.textContent = err.message.split('Error: ').at(-1); };
    const picker = node('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.hidden = true;
    box.append(picker);
    function confirmChange(type, raw, text, backup) {
      const confirm = button(type === 'clear' ? '确认删除教练记录' : '确认覆盖恢复', () => {
        if (box.isConnected) run(type, { backup }, type === 'clear' ? '已删除本机教练记录。' : '已恢复教练记录。', raw);
      });
      status.replaceChildren(node('p', text), button('取消', () => status.replaceChildren()), confirm);
      confirm.focus();
    }
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = '';
      if (!file || busy) return;
      busy = true;
      try {
        const raw = localStorage.getItem(key);
        if (file.size > 16 * 1024 * 1024) throw new Error('备份超过 16 MB，请选择教练单独导出的 JSON。');
        const backup = (await file.text()).replace(/^\uFEFF/, '');
        const { counts: c } = await window.__aimDesktop.coachAssessment(null, { type: 'preview', backup });
        confirmChange('restore', raw, `${file.name}：${c.assessments} 次评估、${c.rounds} 轮、${c.plans} 份计划、${c.reports} 条自评。恢复将覆盖本机教练记录，不合并。`, backup);
      } catch (err) { fail(err); } finally { busy = false; }
    };
    controls.append(button('导出 JSON', async () => {
      if (busy) return;
      busy = true;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) throw new Error('暂无可导出的记录。');
        status.textContent = await window.__aimDesktop.coachExport(raw) ? '备份已导出。' : '已取消导出。';
      } catch (err) { fail(err); } finally { busy = false; }
    }), button('选择备份恢复', () => {
      status.replaceChildren();
      picker.click();
    }), button('删除本机记录', () => {
      const raw = localStorage.getItem(key);
      if (raw === null) { status.textContent = '暂无可删除的记录。'; return; }
      confirmChange('clear', raw, '本机全部教练记录将被删除，无法撤销。建议先导出。');
    }));
    return box;
  }

  function diagnosisPanel(d, map) {
    const box = node('div', null, 'coach-finding');
    if (d.message) {
      box.append(node('b', '教练观察'), node('p', d.message));
      return box;
    }
    const { record } = d;
    const confidence = record.confidence === 'medium' ? '中' : '低';
    box.append(node('b', d.title), node('p', record.observation), node('p', record.explanation),
      node('p', `置信度：${confidence} · ${d.basis}`, 'confidence'));
    const details = node('details');
    details.append(node('summary', '查看依据与适用范围'), node('p', `${map} · ${d.scope}`), node('p', d.threshold));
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
    if (!f) return node('p', '本轮缺少完整的首枪记录。', 'limit');
    if (!f.total) return node('p', '本轮没有移动输入归零后的首枪。', 'limit');
    return node('p', '输入归零后首枪命中 ' + f.hits + '/' + f.total + '，其中移动中开枪 ' + f.moving +
      ' 次、命中 ' + f.movingHits + ' 次。', 'limit');
  }

  function reviewPanel(review) {
    const box = node('div', null, 'coach-first-review');
    box.append(node('b', '移动后的第一枪'), node('p', review.message));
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
    stats.append(node('strong', label), node('span', `命中率中位数 · ${item.valid}/3 轮`));
    el.append(stats);
    if (item.valid && item.valid < 3) el.append(node('p', '样本不足，结果暂定，不计趋势', 'warning'));
    if (!item.valid && item.runs.length && !item.issue) el.append(node('p', '暂无有效样本', 'warning'));
    if (item.range && item.valid > 1) el.append(node('p', `范围 ${item.range.map(pct).join(' – ')}`));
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
      line.append(node('p', s ? `${s.engine} ${s.build} · ${s.weapon} · 限时 ${s.durationSec} 秒 · 灵敏度 ${s.sensitivity} · ${s.resolution}` : '无完整设置快照'));
      if (!r.issue) line.append(firstLine(r));
      el.append(line);
    }
    if (item.firstReview) el.append(reviewPanel(item.firstReview));
    el.append(node('p', item.limit, 'limit'));
    if (item.diagnosis) el.append(diagnosisPanel(item.diagnosis, maps[item.ability]));
    return el;
  }

  const paceName = pace => pace === 'slow' ? '减压' : '标准';
  const time = seconds => seconds == null ? '未记录' : `${Math.floor(seconds / 60)} 分 ${Math.floor(seconds % 60)} 秒`;
  function drillCard(rec) {
    const { scene, name, goal, record } = rec;
    const art = node('div', null, 'coach-cover');
    const image = node('img');
    image.alt = '';
    image.onerror = () => image.remove();
    image.src = `/aim-maps/${scene.mapId}.cover.webp`;
    art.append(image, node('b', name));
    const item = view.items.find(i => i.ability === scene.ability);
    const info = node('div');
    const confidence = record.confidence === 'medium' ? '中' : '低';
    info.append(node('small', `本地已审核 · v${scene.version} · ${scene.difficulty === 'easy' ? '简单' : '困难'} · 60 秒`),
      node('h3', `优先练习 · ${names[scene.ability]}`), node('b', goal),
      node('p', `${maps[scene.ability]} · 命中率中位数 ${pct(item.median)}`, 'delta'),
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
      if (closed) box.append(node('h3', `当次复盘 · ${plan.name || '历史练习'}`), node('b', plan.goal));
      else if (rec.scene) box.append(drillCard(rec));
      else box.append(node('p', rec.message, 'warning'));
      box.append(
        node('p', `预算 ${plan.budgetMin} 分钟 · 计划 ${rounds} 轮，含休息 ${time(plan.plannedSec)} · 实练 ${time(plan.playedSec)}`),
        node('p', `完成 ${runs.length}/${rounds} 轮 · 跳过 ${skipped} 轮 · 中断 ${interrupted} 次`));
      for (const r of runs) {
        const result = r.issue || `${pct(r.value)} · ${r.shots < 10 ? '样本不足' : r.met ? '达到练习目标' : '继续巩固'}`;
        box.append(node('div', `第 ${r.slot} 轮 · ${paceName(r.pace)} · ${end[r.end]} · ${time(r.seconds)} · ${r.hits ?? '—'}/${r.shots ?? '—'} 枪 · ${result}`));
        if (!r.issue) {
          const first = firstLine(r);
          first.dataset.roundId = r.id;
          box.append(first);
        }
      }
      if (plan.firstReview) box.append(reviewPanel(plan.firstReview));
      box.append(node('p', '练习不计入基准趋势。每轮至少 10 枪，减压目标 40%，标准目标 50%（试行）。切换只调整节奏提示与目标，场景难度不变。', 'limit'));
      if (!closed) {
        box.append(node('p', `${paceName(pace)} · Vandal · 每轮限时 60 秒，轮间休息 30 秒。${pace === 'slow' ? '放慢节奏，逐个确认。' : '按正常节奏练习。'}`));
        const controls = buttons();
        if (rec.scene) controls.append(button(`进入第 ${plan.index + 1} 轮`, () => action('launch'), 'primary'));
        controls.append(button(pace === 'normal' ? '切换减压' : '恢复标准', () => action('pace')),
          button('跳过本轮', () => action('skip')), button('疲劳，结束训练', () => action('rest')));
        box.append(controls);
        return box;
      }
      if (runs.length) {
        const feedback = buttons();
        feedback.append(node('span', '这次能按提示完成动作吗？'));
        for (const [key, text] of [['steady', '能稳定做到'], ['rushed', '有些仓促'], ['fatigued', '感到疲劳'], ['difficult', '难度偏高'], ['bored', '有点枯燥']]) {
          const b = button(text, () => action('feedback', { feedback: key }));
          b.setAttribute('aria-pressed', String(key === plan.feedback));
          feedback.append(b);
        }
        box.append(feedback);
      }
    }
    if (!rec?.scene) return box;
    if (plan) box.append(node('h3', '再次练习'));
    box.append(drillCard(rec));
    const next = view.cycle?.adjustment;
    if (next) box.append(node('p', '建议：' + paceName(next.pace) + ' · 最多 ' + next.cap + ' 轮，按可用时间缩短。'));
    const options = buttons();
    const budget = node('input');
    budget.type = 'number'; budget.min = '1'; budget.max = '1440'; budget.value = String(plan?.budgetMin ?? 5);
    const label = node('label', '可用分钟 '); label.append(budget);
    const tired = node('input'); tired.type = 'checkbox'; tired.checked = plan?.feedback === 'fatigued';
    const status = node('label'); status.append(tired, ' 今天有些累（减压，最多 2 轮）');
    options.append(label, status, button('生成计划', () => run('plan', { budgetMin: budget.valueAsNumber, tired: tired.checked, sceneId: rec.scene.id }), view.lobby.step === 'plan' ? 'primary' : ''));
    box.append(options);
    return box;
  }

  function cyclePanel(c) {
    const box = node('article', null, 'coach-cycle');
    const a = c.adjustment;
    box.append(node('h3', c.due ? '周期检查 · 建议复测' : '周期检查'),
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
    box.append(node('h3', '对局自评'), node('p', '由你填写，仅用于下局观察，不计入训练成绩。'));
    const goals = { headLine: '清角前预置头线', stop: '第一枪前停稳', angle: '守住一个角度再开火' };
    const levels = { easy: '轻松', medium: '一般', hard: '吃力' };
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
    const goal = field('目标', goals);
    goal.value = c.matches.at(-1)?.goal ?? (view.recommendation?.scene?.ability === 'duel' ? 'angle' : 'headLine');
    const opportunities = field('机会次数');
    const successes = field('成功次数');
    const difficulty = field('主观难度', levels);
    difficulty.value = 'medium';
    fields.append(button('保存自评', () => run('match', { previous: c.previousMatch, goal: goal.value,
      opportunities: opportunities.valueAsNumber, successes: successes.valueAsNumber, difficulty: difficulty.value })));
    box.append(fields);
    return box;
  }

  function comparison() {
    const box = node('article', null, 'coach-comparison');
    const table = node('table');
    table.createCaption().textContent = '初测与复测对比';
    const head = table.createTHead().insertRow();
    for (const title of ['能力', '初测', '复测', '变化（百分点）']) {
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
      initial: complete ? '需要重新初测' : '建立个人基线',
      active: view.baselineId ? '基准复测' : '基准初测', paused: '评估已暂停',
      practice: '继续训练', blocked: '练习暂不可用', plan: '今日推荐',
      retest: view.cycle?.due ? '到期复测' : '基准复测',
    };
    const head = node('header');
    head.append(node('small', `教练大厅   /   协议 v${view.version}   ·   仅本机保存`), button('返回大厅  ×', close));
    const banner = node('section');
    const compared = complete && view.baselineId;
    const count = training ? view.plan.rounds : total;
    const done = training ? view.plan.index : progress;
    const label = training ? '计划进度' : view.baselineId ? '复测' : '初测';
    banner.append(node('h2', titles[step]), node('b', `${label} · ${done} / ${count} 轮`));
    const track = node('div', null, 'track');
    for (let i = 0; i < count; i++) track.append(node('i', '', i < done ? 'done' : i === done && (ongoing || training) ? 'next' : ''));
    const actions = node('footer');
    if (ongoing && !next) {
      actions.append(button('结束旧评估', () => run('abort')));
    } else if (ongoing) {
      if (state === 'active') {
        actions.append(button(next.phase === 'warmup' ? '进入熟悉轮' : '进入计分轮', () => run('launch'), 'primary'), button('暂停评估', () => run('pause')));
      } else actions.append(button('恢复评估', () => run('resume'), 'primary'));
      actions.append(button('终止本次', () => actions.replaceChildren(node('span', '终止后保留记录，无法续练。'), button('取消', render), button('确认终止', () => run('abort')))));
    } else if (!training) {
      if (canRetest) actions.append(button('按初测条件复测', () => run('start', { retest: true }), step === 'retest' ? 'primary' : ''));
      actions.append(button(complete || view.baselineId ? '重新初测' : '开始初测', () => run('start'), canRetest ? '' : 'primary'));
    }
    const guide = node('div', null, 'coach-lead');
    if (state === 'aborted') guide.append(node('p', '上次评估已终止，已保留当时的记录。'));
    if (step === 'initial') guide.append(node('p', complete ? '初测没有有效计分轮。请检查下方报告，重新初测后再复测。' :
      '先测定位与首发、守点对枪。获得有效成绩后，教练会根据重复出现的问题推荐练习。', complete ? 'warning' : ''));
    if (view.cycle?.due && !training && canRetest) guide.append(node('p', view.cycle.dueReason + '建议按初测条件复测。', 'delta'));
    if (step === 'retest' && view.recommendation?.message) guide.append(node('p', view.recommendation.message));
    const info = node('div', null, 'guide');
    if (ongoing && next) info.append(node('b', `下一轮 · ${maps[next.ability]}  /  ${next.phase === 'warmup' ? '熟悉操作，不计分' : `计分 ${progress % 4}/3`}`));
    if (last) info.append(node('p', `上一轮${last.phase === 'warmup' ? '（熟悉）' : ''}：${last.issue || `命中 ${last.hits} / ${last.shots} 枪`}`, last.issue ? 'warning' : ''));
    const native = localStorage.getItem('aim-3d-engine-v1') === 'native' && window.__aimDesktop?.native;
    if (native && window.__aimNativeRound?.trueStretch) {
      info.append(node('p', '本次使用 2090×1440 真拉伸。首次使用此比例时请重新初测，后续复测也从真拉伸入口启动。'));
    }
    info.append(node('p', (native ? '原生' : 'Web') + ' 引擎 · Vandal · 每轮限时 60 秒。每项先熟悉 1 轮，再测 3 轮。命中率 = 命中枪数 ÷ 总枪数。'));
    if (native) info.append(node('p', '复测请与初测使用相同引擎版本。全程使用 Vandal，避免切枪、购买、使用技能或暂停计时。支持逐枪采样的版本会分析移动输入归零后的首枪。'));
    if (!complete) info.append(node('p', '请先确认灵敏度、准星、分辨率和帧率稳定。结算后 5 秒自动进入下一项，也可立即继续或取消倒计时。中途退出需重练本轮。'));
    const grid = node('div', null, 'cards');
    const gaps = node('div', null, 'gaps');
    for (const item of items) {
      if (item.reviewed) grid.append(card(item));
      else {
        const row = node('div');
        row.append(node('b', names[item.ability]), node('span', item.ability === 'movement' ? '待补场景' : '待审核'), node('span', item.limit));
        gaps.append(row);
      }
    }
    const plan = complete && (view.plan || view.recommendation.scene) ? planPanel(view.recommendation, view.plan) : null;
    const review = training ? null : view.cycle;
    panel.replaceChildren(head, banner, track, notice, guide);
    if (!complete) panel.append(info);
    if (step !== 'plan' && !training) panel.append(actions);
    if (plan) panel.append(plan);
    if (step === 'plan') panel.append(actions);
    if (complete) panel.append(node('h3', compared ? '复测报告' : '初测报告'), info);
    if (compared) panel.append(comparison());
    if (review && view.hasBaseline) panel.append(cyclePanel(review));
    if (review) panel.append(matchPanel(review));
    panel.append(grid, gaps, dataPanel());
    panel.scrollTop = 0;
    panel.querySelector('.primary')?.focus({ preventScroll: true });
  }

  async function run(type, extra = {}, message = '', expected) {
    if (busy) return;
    busy = true;
    try {
      if (type === 'launch' && (!window.__aimLobby?.ready() || window.__aimPlaylist?.live)) {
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
      notice.textContent = type === 'match' ? '对局自评已保存，仅在本机可见。' : message;
      if (data.launch) launch(data.launch);
      else if (panel.open) render();
      return '';
    } catch (err) {
      const error = type === 'read' ? '无法读取教练记录，原记录已保留。可选择有效备份恢复。' :
        err.name === 'QuotaExceededError' ? '本地空间不足，原记录已保留。请先导出备份。' :
          `未保存本次操作：${err.message.split('Error: ').at(-1)}`;
      if (type === 'read') panel.replaceChildren(button('返回大厅', close), notice, dataPanel(true));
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
    if (planId) return view.plan.closed ? { label: '查看复盘' } :
      { label: '下一项', detail: `练习 ${view.plan.index + 1}/${view.plan.rounds}`, next: { planId, index: view.plan.index } };
    if (view.next) return { label: '下一项', next: {},
      detail: `${maps[view.next.ability]} · ${view.next.phase === 'warmup' ? '熟悉轮' : `计分 ${view.progress % 4}/3`}` };
    if (!view.lobby.canRetest) return { label: '查看报告' };
    return view.baselineId ? { label: '查看对比表' } : { label: '进入复测', retest: true };
  }

  // Keep the assessment token and save checks on the same path as manual progression.
  function countdown(actions, control, saved) {
    const cancel = button('取消倒计时', stop, 'coach-cancel');
    const title = control.firstChild;
    const until = performance.now() + 5000;
    const listeners = new AbortController();
    const options = { signal: listeners.signal, capture: true };
    function stop() {
      listeners.abort();
      cancel.remove();
      title.textContent = '下一项';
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
      if (error || !advance || !(advance.next || advance.retest)) return open(error);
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
