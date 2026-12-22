(() => {
  'use strict';
  const zh = !window.__aimLang?.code || window.__aimLang.code === 'zh';
  const L = (cn, en) => zh ? cn : en;
  function el(tag, cls = '', text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(text, action, cls = '') {
    const node = el('button', cls, text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }
  const call = (action, data) => window.__aimDesktop.coachAI(action, data);
  const message = err => err?.message?.split('Error: ').at(-1) || L('操作失败，请重试。', 'Unable to complete this action.');
  // One shared modal for settings opened from the chat. The data tab renders the same form inline.
  function settings(onClose) {
    if (document.getElementById('coach-api-dialog')) return;
    const dialog = el('dialog');
    dialog.id = 'coach-api-dialog';
    dialog.setAttribute('aria-label', L('API 配置', 'API settings'));
    dialog.setAttribute('data-aim-no-translate', '');
    const close = button(L('返回对话', 'Back to chat'), () => dialog.close(), 'ca-back');
    const box = el('section', 'api-settings-container');
    dialog.append(close, box);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    window.__initAPISettings(box, { done: () => dialog.close() });
  }
  window.__coachingUI = Object.freeze({ el, button, L, call, message, settings });
})();