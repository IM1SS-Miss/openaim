// One in-memory conversation. Only successful question/answer pairs are reused.
(() => {
  'use strict';
  const { el, button, L, call, message, settings } = window.__coachingUI;
  window.__coachChat = function createChat(container, contextFor, onPreview, project) {
    const head = el('div', 'cd-chat-head');
    const provider = el('span', 'cd-status', L('正在读取配置…', 'Loading settings…'));
    const config = button(L('配置 API', 'API settings'), () => settings(update), 'cd-config');
    const clear = button(L('清空对话', 'Clear'), reset, 'cd-clear');
    clear.id = 'dialog-chat-clear';
    head.append(el('h2', '', L('AI 教练', 'AI coach')), provider, config, clear);
    const messages = el('div', 'cd-messages');
    messages.id = 'dialog-chat-messages';
    messages.setAttribute('role', 'log');
    messages.setAttribute('aria-live', 'polite');
    const welcome = el('div', 'cd-empty');
    const intro = el('p');
    const suggestions = el('div', 'cd-starters');
    welcome.append(el('span', 'cd-signal', '✦'), el('h3', '', L('今天想复盘什么？', 'What would you like to review?')), intro, suggestions);
    for (const [title, prompt] of [
      [L('分析已有项目', 'Review projects'), L('分析我现有的训练项目和训练清单。哪些已练过，哪些值得加入下一次训练？请用具体项目名称。', 'Review my existing drills and playlists. What have I practiced and what should I try next?')],
      [L('找出薄弱环节', 'Find weak spots'), L('根据近期有效样本，哪些能力需要优先练习？说明判断依据和不确定性。', 'Which skills need work based on valid samples? Explain your evidence and uncertainty.')],
      [L('安排 15 分钟训练', 'Plan 15 minutes'), L('根据当前计划和本机可练项目，安排一份含休息时间的 15 分钟训练。', 'Using the current plan and local drills, plan a 15-minute session with breaks.')],
    ]) suggestions.append(button(title, () => { input.value = prompt; changed(); input.focus(); }));
    messages.append(welcome);
    const compose = el('form', 'cd-compose');
    const input = el('textarea', 'cd-input');
    input.id = 'dialog-chat-input';
    let focus;
    if (project) {
      input.value = L('请分析「' + project.name + '」适合练什么，结合我已有的训练记录给出建议。如果没有练过，请说明如何开始。',
        'Review "' + project.name + '" against my training history. If I have never practiced it, explain how to start.');
      focus = el('span', 'cd-focused', L('当前项目 · ', 'Selected drill · ') + project.name);
      focus.title = project.name;
      container.classList.add('has-project');
    }
    input.rows = 3;
    input.maxLength = 6000;
    input.placeholder = L('输入问题，或选择上方的复盘主题…', 'Ask about your training or choose a topic…');
    input.setAttribute('aria-label', L('给教练的消息', 'Message your coach'));
    const tools = el('div', 'cd-form-foot');
    const attachment = el('label', 'cd-attach');
    const include = el('input');
    include.type = 'checkbox';
    include.checked = true;
    attachment.append(include, el('span', '', L('附上训练摘要', 'Include training summary')));
    const preview = button(L('查看摘要', 'Preview'), () => onPreview(input.value), 'cd-preview-button');
    const hint = el('span', 'cd-hint', 'Ctrl + Enter');
    const send = button(L('发送', 'Send'), () => {}, 'cd-send');
    send.type = 'submit';
    send.id = 'dialog-chat-send';
    const stop = button(L('停止', 'Stop'), () => cancel(), 'cd-stop');
    const feedback = el('p', 'cd-feedback');
    feedback.setAttribute('role', 'status');
    const note = el('p', 'cd-transfer');
    const local = button(L('离线分析', 'Offline (CN)'), analyzeLocal, 'cd-local');
    tools.append(attachment, preview, hint, local, send, stop);
    compose.append(feedback, input, tools, note);
    container.append(head, messages, compose);
    if (focus) messages.before(focus);
    let history = [], busy = false, cfg = null, serial = 0, disposed = false;
    function changed() {
      preview.disabled = !include.checked || busy;
      local.disabled = busy;
      note.textContent = include.checked ? L('发送时将问题、最近对话与训练摘要交给所选服务。关闭页面即清空对话。', 'Sending shares your message, recent chat and summary with this service. Closing clears the chat.') :
        L('仅发送问题和最近对话。如需排除之前的分析，请先清空对话。', 'Only your message and recent chat are sent. Clear chat to exclude earlier analysis.');
      send.textContent = cfg?.configured ? L('发送', 'Send') : L('配置 API', 'Set up API');
      send.disabled = busy || (!!cfg?.configured && !input.value.trim());
      send.hidden = busy;
      stop.hidden = !busy;
      clear.disabled = !history.length && messages.contains(welcome) && !busy;
      config.disabled = busy;
      include.disabled = busy;
    }
    function reset() {
      if (busy) cancel();
      history = [];
      messages.replaceChildren(welcome);
      feedback.textContent = '';
      input.value = '';
      changed();
      input.focus();
    }
    function cancel() {
      if (!busy) return;
      serial++;
      busy = false;
      call('cancel').catch(() => {});
      messages.querySelector('.cd-pending')?.closest('article')?.remove();
      feedback.textContent = L('已停止本次请求。', 'Request stopped.');
      changed();
    }
    async function update() {
      try {
        const next = await call('read');
        if (disposed) return;
        if (cfg?.configured && (cfg.endpoint !== next.endpoint || cfg.provider !== next.provider || !next.configured)) {
          const draft = input.value;
          reset();
          input.value = draft;
        }
        cfg = next;
        provider.textContent = cfg.configured ? cfg.model : L('尚未配置', 'Not configured');
        provider.title = cfg.configured ? cfg.endpoint : '';
        provider.dataset.ready = cfg.configured ? 'yes' : 'no';
        config.textContent = L('API 配置', 'API settings');
        intro.textContent = cfg.configured ?
          L('可以从最近的训练和现有清单入手，选一个问题开始。', 'Choose a question about your recent training and playlists.') :
          L('输入动作或点「离线分析」查看今日建议。无需配置 API。', 'Choose offline analysis for local guidance in Chinese.');
      } catch (err) {
        cfg = null;
        provider.textContent = L('配置不可用', 'Settings unavailable');
        feedback.textContent = message(err);
      }
      changed();
    }
    function bubble(role, value) {
      const row = el('article', 'cd-message cd-' + role);
      const content = el('div', 'cd-message-text', value);
      row.append(el('b', '', role === 'user' ? L('你', 'You') : L('AI 教练', 'AI coach')), content);
      messages.append(row);
      messages.scrollTop = messages.scrollHeight;
      return content;
    }
    async function analyzeLocal() {
      if (busy || disposed) return;
      const question = input.value.trim() || '根据我的训练数据今天练什么';
      const id = ++serial;
      busy = true;
      changed();
      feedback.textContent = '';
      try {
        const r = await window.__aimDesktop.aimAdvice(question, include.checked);
        if (id !== serial || disposed) return;
        const ref = r.matches[0]?.citation;
        const data = include.checked && /本周|这周|近期|训练数据|训练记录|我的命中率/.test(question) ? await contextFor(question).catch(() => null) : null;
        if (id !== serial || disposed) return;
        welcome.remove();
        bubble('user', question);
        input.value = '';
        const week = data?.week;
        const weekly = week && ('本周 · ' + week.rounds + ' 轮，实练 ' + week.seconds + ' 秒。' +
          (week.shots ? week.samples + ' 轮有准确枪数，合计 ' + week.hits + '/' + week.shots + '（' +
            week.accuracy.toFixed(1) + '%）。不同场景合计仅供概览。' : '暂无可核对的命中数。'));
        const clip = r.matches[0]?.clip;
        const content = bubble('assistant', [weekly, r.evidence, clip && '官方演示画面 · ' + clip.observation,
          (ref || (!weekly && !r.evidence)) && r.answer,
          ref && '资料置信度 · ' + r.matches[0].confidence.label + '。' + r.matches[0].confidence.reason,
          ref && ref.kind + ' · ' + ref.title, ref?.url].filter(Boolean).join('\n'));
        content.previousElementSibling.textContent = '离线分析 · 本条问答不加入联网历史';
        if (r.plan) content.append(el('br'), button('打开枪法专项', () => window.__aimDesktop.openAimLab(question)));
        messages.scrollTop = messages.scrollHeight;
      } catch (err) { feedback.textContent = message(err); }
      finally { if (id === serial) { busy = false; changed(); } }
    }
    async function submit(e) {
      e.preventDefault();
      if (busy || disposed) return;
      if (!cfg?.configured) { settings(update); return; }
      const question = input.value.trim();
      if (!question) return;
      const id = ++serial;
      busy = true;
      feedback.textContent = '';
      changed();
      let pending;
      try {
        const context = include.checked ? await contextFor(question) : undefined;
        if (id !== serial || disposed) return;
        welcome.remove();
        bubble('user', question);
        input.value = '';
        pending = bubble('assistant', L('正在分析…', 'Analyzing…'));
        pending.classList.add('cd-pending');
        const answer = await call('chat', { question, context, history: history.slice(-16) });
        if (id !== serial || disposed) return;
        pending.classList.remove('cd-pending');
        pending.textContent = answer;
        history.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
        history = history.slice(-16);
        messages.scrollTop = messages.scrollHeight;
      } catch (err) {
        if (id !== serial || disposed) return;
        if (pending) {
          pending.className = 'cd-message-text cd-error';
          pending.textContent = message(err);
          if (!input.value) input.value = question;
        } else feedback.textContent = message(err);
      } finally {
        if (id === serial && !disposed) {
          busy = false; changed(); input.focus();
        }
      }
    }
    compose.addEventListener('submit', submit);
    input.addEventListener('input', changed);
    include.addEventListener('change', changed);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && e.keyCode !== 229) submit(e);
    });
    changed();
    update();
    return { dispose() { disposed = true; cancel(); history = []; }, focus: () => input.focus() };
  };
})();
