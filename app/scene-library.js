(() => {
  const invoke = window.__aimDesktop?.sceneLibrary;
  if (!invoke || window.__aimScenes) return;
  const el = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  const panel = el('dialog');
  panel.id = 'scene-library';
  panel.setAttribute('aria-label', '场景库');
  panel.setAttribute('aria-modal', 'true');
  panel.addEventListener('keydown', e => e.stopPropagation());
  panel.addEventListener('close', () => panel.remove());
  const status = el('p');
  status.setAttribute('role', 'status');
  const list = el('div');
  let busy = false;
  function button(text, action, cls) {
    const b = el('button', text, cls);
    b.type = 'button';
    b.onclick = async e => {
      e.stopPropagation();
      if (busy) return;
      busy = true;
      try { await action(); }
      catch (error) { status.textContent = error.message.split('Error: ').pop(); }
      finally { busy = false; }
    };
    return b;
  }
  const source = el('select');
  source.setAttribute('aria-label', '文件来源');
  source.add(new Option('本地文件', 'file'));
  source.add(new Option('爱收徒编辑器', 'ishoutu'));
  const entry = () => button('场景库', () => open(), 'coach-entry scene-entry');
  window.__aimScenes = { entry };
  const resume = 'scene-library-return';
  // The game's original cards are built from the workshop list on page load.
  function refresh(message) {
    sessionStorage.setItem(resume, JSON.stringify({ message, source: source.value }));
    location.reload();
  }
  function available() {
    if (window.__aimPlaylist?.live || window.__aimCoachRun || !window.__aimLobby?.ready()) {
      status.textContent = '请先结束当前训练并返回大厅。';
      return false;
    }
    return true;
  }
  async function add() {
    if (!available()) return;
    const result = await invoke('import', source.value);
    if (!result) return;
    if (result.duplicate) status.textContent = '此版本已在场景库中，无需重复导入。';
    else refresh('已导入，可以开始自由训练。');
  }
  function row(item) {
    const { code, name, author, seconds, origin, version, mapId } = item;
    const card = el('article');
    const info = el('div');
    const from = item.source === 'ishoutu' ? '爱收徒' : '本地';
    info.append(el('strong', name), el('span', `${from} · ${author} · ${mapId || '训练场'} · ${seconds} 秒`),
      el('small', `版本 ${version.slice(0, 8)}${origin ? '　原编号 ' + origin : ''}`));
    const controls = el('div', '', 'scene-tools');
    const play = button('自由训练', () => {
      if (!available()) return;
      if (window.__aimLobby.start(code)) panel.close();
      else status.textContent = '大厅尚未加载此场景，请稍后重试。';
    }, 'scene-go');
    const save = button('导出', async () => {
      if (await invoke('export', code)) status.textContent = '已导出原始 JSON 文件。';
    });
    const remove = button('移除', () => {
      if (!available()) return;
      controls.replaceChildren(button('确认移除', async () => {
        await invoke('remove', code);
        refresh('已移除此版本，原文件和历史成绩保留。');
      }, 'scene-delete'), button('取消', () => controls.replaceChildren(play, save, remove)));
    });
    controls.append(play, save, remove);
    card.append(info, controls);
    return card;
  }
  async function open(message = '') {
    status.textContent = message;
    const title = el('header');
    title.append(el('h2', '场景库'), button('返回大厅', () => panel.close()));
    const tools = el('div', '', 'scene-tools');
    tools.append(source, button('导入 JSON', add, 'scene-go'));
    list.replaceChildren();
    panel.replaceChildren(title, el('p', '导入的场景仅供自由训练，不计入个人能力趋势。'), tools, status, list);
    document.body.append(panel);
    panel.showModal();
    const { items, skipped } = await invoke('list');
    if (skipped) status.textContent += ` 已跳过 ${skipped} 个损坏、不兼容或超出容量的文件。`;
    if (items.length) list.replaceChildren(...items.map(row));
    else list.append(el('p', '还没有导入场景。选择文件来源，再导入编辑器导出的 v2 场景或本地场景包（最大 8 MB）。', 'scene-empty'));
  }
  if (sessionStorage.getItem(resume)) {
    const timer = setInterval(() => {
      if (!window.__aimLobby?.ready()) return;
      clearInterval(timer);
      const data = JSON.parse(sessionStorage.getItem(resume));
      sessionStorage.removeItem(resume);
      source.value = data.source;
      open(data.message).catch(error => { status.textContent = error.message; });
    }, 150);
    setTimeout(() => clearInterval(timer), 30000);
  }
})();
