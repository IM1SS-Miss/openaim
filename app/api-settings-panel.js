(() => {
  'use strict';
  const { el, button, L, call, message } = window.__coachingUI;
  const labels = { deepseek: 'DeepSeek', openai: 'OpenAI', custom: L('自定义兼容 API', 'Custom API') };
  const defaults = { provider: 'deepseek', model: 'deepseek-flash', endpoint: 'https://api.deepseek.com', effort: 'high', timeout: 90000, retries: 0 };
  const oldKey = 'coaching-api-config-v1';
  window.__initAPISettings = async (container, options = {}) => {
    const form = el('form', 'ca-settings');
    form.autocomplete = 'off';
    form.setAttribute('data-aim-no-translate', '');
    const top = el('div', 'ca-heading');
    const indicator = el('span', 'ca-indicator', L('读取中…', 'Loading…'));
    top.append(el('h3', '', L('API 配置', 'API settings')), indicator);
    const status = el('p', 'ca-feedback');
    status.setAttribute('role', 'status');
    const controls = el('fieldset');
    controls.disabled = true;
    const fields = el('div', 'ca-fields');
    const field = (label, id, type, parent = fields) => {
      const wrap = el('label', 'ca-field');
      wrap.append(el('span', '', label));
      const input = el(type === 'select' ? 'select' : 'input', 'api-input');
      input.name = id;
      input.id = (options.done ? 'dialog-' : '') + id;
      if (type !== 'select') input.type = type;
      input.spellcheck = false;
      wrap.append(input);
      parent.append(wrap);
      return input;
    };
    const provider = field(L('服务商', 'Provider'), 'api-provider', 'select');
    for (const [key, label] of Object.entries(labels)) provider.add(new Option(label, key));
    const model = field(L('模型名称', 'Model'), 'api-model', 'text');
    model.maxLength = 160;
    model.placeholder = L('填写服务商提供的模型 ID', 'Model ID');
    const deepseek = field(L('模型名称', 'Model'), 'deepseek-model', 'select');
    deepseek.add(new Option('deepseek-flash', 'deepseek-flash'));
    deepseek.add(new Option('DeepSeek V4 Pro', 'deepseek-v4-pro'));
    const endpoint = field(L('接口地址', 'API endpoint'), 'custom-endpoint', 'text');
    endpoint.placeholder = 'https://example.com/v1';
    endpoint.maxLength = 2048;
    const key = field('API Key', 'api-key', 'password');
    key.autocomplete = 'new-password';
    key.maxLength = 8192;
    const advanced = el('details', 'ca-advanced');
    const effort = field(L('思考强度', 'Reasoning effort'), 'api-effort', 'select');
    for (const value of ['low', 'high', 'max']) effort.add(new Option(value, value));
    const context = el('div', 'ca-field');
    context.append(el('span', '', L('上下文窗口', 'Context window')), el('b', '', '1,048,576 tokens'));
    fields.append(context);
    const extra = el('div', 'ca-fields');
    advanced.append(el('summary', '', L('高级设置', 'Advanced')), extra);
    const timeout = field(L('超时（毫秒）', 'Timeout (ms)'), 'api-timeout', 'number', extra);
    Object.assign(timeout, { min: '5000', max: '120000', step: '1' });
    const retries = field(L('服务繁忙时重试次数', 'Retries on busy service'), 'api-retries', 'number', extra);
    Object.assign(retries, { min: '0', max: '3', step: '1' });
    const info = el('p', 'ca-muted', L('使用 Chat Completions 格式。可填根地址、/v1 或完整接口。测试会发送简短请求，可能产生费用，不附训练数据。密钥由系统加密，单独保存在本机。', 'Use a Chat Completions base URL or full endpoint. Testing sends a short, potentially billable request without training data. Keys are encrypted on this PC.'));
    const actions = el('div', 'ca-actions');
    const save = button(L('保存配置', 'Save'), () => submit('save'), 'ca-accent');
    const test = button(L('测试连接', 'Test connection'), () => submit('test'), 'api-test-btn');
    const clear = button(L('清除配置', 'Clear settings'), () => {
      confirm.hidden = false; clear.hidden = true; confirm.querySelector('button').focus();
    }, 'ca-clear');
    const confirm = el('span', 'ca-confirm');
    confirm.hidden = true;
    function cancelClear() { confirm.hidden = true; clear.hidden = false; }
    confirm.append(button(L('取消', 'Cancel'), cancelClear), button(L('确认清除', 'Confirm clear'), () => submit('clear'), 'ca-clear'));
    actions.append(save, test, clear, confirm);
    controls.append(fields, advanced, info, actions);
    form.append(top, controls, status);
    form.onsubmit = e => { e.preventDefault(); submit('save'); };
    container.replaceChildren(form);
    let saved, pending = false, draftProvider;
    const drafts = {};
    function feedback(text, type = '') { status.textContent = text; status.dataset.kind = type; }
    function sameAddress() {
      return saved?.hasKey && provider.value === saved.provider &&
        (provider.value === 'openai' || endpoint.value.trim().replace(/\/+$/, '') === saved.endpoint);
    }
    function keyHint() {
      key.placeholder = sameAddress() ? L('已加密保存，留空沿用', 'Saved, leave empty to reuse') :
        provider.value !== 'custom' ? L('请输入 API Key', 'Enter API key') : L('无密钥服务可留空', 'Optional for local services');
    }
    function show(values) {
      provider.value = draftProvider = values.provider;
      const isDeepSeek = values.provider === 'deepseek';
      model.parentElement.hidden = isDeepSeek;
      deepseek.parentElement.hidden = !isDeepSeek;
      effort.parentElement.hidden = context.hidden = !isDeepSeek;
      model.value = isDeepSeek ? '' : values.model || '';
      deepseek.value = isDeepSeek ? values.model : defaults.model;
      effort.value = values.effort || defaults.effort;
      endpoint.value = values.endpoint || '';
      endpoint.disabled = provider.value !== 'custom';
      key.value = values.apiKey || '';
      timeout.value = values.timeout;
      retries.value = values.retries;
      keyHint();
    }
    function apply(values) {
      saved = values;
      for (const name of Object.keys(drafts)) delete drafts[name];
      show(values);
      indicator.textContent = saved.configured ? L('已保存', 'Saved') : L('未配置', 'Not set');
      indicator.dataset.state = saved.configured ? 'saved' : '';
      clear.disabled = !saved.configured && !localStorage.getItem(oldKey);
      cancelClear();
    }
    const draft = () => ({ provider: draftProvider, model: draftProvider === 'deepseek' ? deepseek.value : model.value.trim(),
      effort: effort.value, endpoint: endpoint.value.trim(),
      apiKey: key.value.trim(), timeout: Number(timeout.value), retries: Number(retries.value), keepKey: !!sameAddress() });
    provider.onchange = () => {
      drafts[draftProvider] = draft();
      const which = provider.value;
      show(drafts[which] || (which === 'openai'
        ? { ...defaults, provider: 'openai', model: 'gpt-6-luna', endpoint: 'https://api.openai.com/v1' }
        : which === 'custom' ? { ...defaults, provider: 'custom', model: '', endpoint: '' } : defaults));
    };
    form.oninput = () => {
      keyHint(); feedback(''); indicator.textContent = L('尚未保存', 'Unsaved'); indicator.dataset.state = '';
    };
    async function submit(action) {
      if (pending) return;
      pending = true;
      const values = draft();
      controls.disabled = true;
      feedback(action === 'test' ? L('正在验证模型是否能回答…', 'Checking model…') : L('处理中…', 'Working…'));
      try {
        const result = await call(action, action === 'clear' ? undefined : values);
        if (action === 'test') {
          indicator.textContent = L('测试通过', 'Test passed');
          indicator.dataset.state = 'saved';
          feedback(L('模型已响应。保存后对话将使用此配置。', 'Model responded. Save to use these settings.'), 'success');
          return;
        }
        localStorage.removeItem(oldKey);
        apply(result);
        feedback(action === 'clear' ? L('已清除本机 API 配置。', 'Settings cleared.') : L('已保存，可进入对话分析。', 'Saved. You can now ask the coach.'), 'success');
        const other = document.querySelector('#aim-coach .api-settings-container');
        if (options.done && other && other !== container) window.__initAPISettings(other);
        if (action === 'save') options.done?.();
      } catch (err) { feedback(message(err), 'error'); }
      finally { pending = false; controls.disabled = false; }
    }
    try {
      const cfg = await call('read');
      if (!container.isConnected) return;
      apply(cfg);
      // Earlier builds wrote plaintext into localStorage. Only migrate after an explicit save.
      if (!cfg.configured && localStorage.getItem(oldKey)) {
        try {
          const old = JSON.parse(localStorage.getItem(oldKey));
          const which = old.selectedAPI === 'custom' ? 'custom' : 'openai';
          const oldApi = old.apis[which];
          show({ ...defaults, provider: which, endpoint: which === 'custom' ? oldApi.endpoint : 'https://api.openai.com/v1',
            model: oldApi.model, apiKey: oldApi.apiKey, timeout: old.timeout || 30000, retries: Math.min(3, old.retries ?? 1) });
          feedback(L('检测到旧配置，核对后保存可改用系统加密并清除旧配置。', 'Review and save to encrypt and remove legacy settings.'));
        } catch { feedback(L('旧配置无法读取，可重新填写或清除。', 'Could not read old settings. Re-enter or clear them.'), 'error'); }
      } else if (cfg.configured && localStorage.getItem(oldKey)) {
        feedback(L('旧版设置仍保存在网页存储中。确认当前配置后点击保存，可移除旧配置。', 'Save your current settings to remove the previous unencrypted settings.'));
      }
    } catch (err) {
      apply({ ...defaults, configured: false, hasKey: false });
      clear.disabled = false;
      feedback(message(err), 'error');
    } finally { controls.disabled = false; }
  };
})();
