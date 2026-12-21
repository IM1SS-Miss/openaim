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
  const catalog = window.__aimDesktop.sceneCatalog;
  const difficulty = { easy: '简单', normal: '一般', hard: '困难', extreme: '极难' };
  const pageSize = 12;
  const query = el('input');
  query.type = 'search';
  query.placeholder = '搜索作品、作者或分享码';
  query.setAttribute('aria-label', query.placeholder);
  const category = el('select');
  category.setAttribute('aria-label', '场景类型');
  category.add(new Option('全部类型', ''));
  category.add(new Option('地图场景', 'map'));
  category.add(new Option('小球场景', 'ball'));
  const changes = el('select');
  changes.setAttribute('aria-label', '目录变动');
  changes.add(new Option('全部作品', ''));
  changes.add(new Option('本次新增', 'new'));
  changes.add(new Option('本次更新', 'updated'));
  const summary = el('p', '', 'catalog-summary');
  const results = el('div');
  const localByOrigin = new Map();
  let snapshot, page, localItems;
  function catalogRow(item) {
    const card = el('article');
    const info = el('div');
    const local = localByOrigin.get(item.code);
    const type = item.category === 'map' ? '地图场景' : '小球场景';
    const change = item.change === 'new' ? '新增' : item.change === 'updated' ? '更新' : '';
    const heading = el('strong', item.title);
    if (change) heading.append(el('em', change));
    info.append(heading, el('span', [item.authorName || '未知作者', type, difficulty[item.difficulty], item.mapId].filter(Boolean).join(' · ')),
      el('small', '分享码 ' + item.code + '　公开版 v' + item.version + (item.updatedTime ? ' · ' + item.updatedTime.slice(0, 10) : '')));
    card.append(info, local ? button('本地可练 ›', () => showLocal('', item.code), 'scene-go') : el('span', '仅在线可见', 'catalog-online'));
    return card;
  }
  function renderPage(next = 0) {
    page = next;
    const search = query.value.trim().toLowerCase();
    const matches = snapshot.items.filter(i => (!category.value || i.category === category.value) &&
      (!changes.value || i.change === changes.value) && [i.title, i.authorName, i.code].some(v => v.toLowerCase().includes(search)));
    const stamp = snapshot.syncedAt ? '上次同步 ' + new Date(snapshot.syncedAt).toLocaleString('zh-CN') : '尚未同步';
    summary.textContent = matches.length + ' / ' + snapshot.items.length + ' 件　' + stamp;
    const slice = matches.slice(page * pageSize, (page + 1) * pageSize);
    results.replaceChildren(...slice.map(catalogRow));
    if (!slice.length) results.append(el('p', snapshot.syncedAt ? '没有匹配作品，请调整筛选条件。' : '点击「同步目录」获取公开作品。同步后可离线搜索。', 'scene-empty'));
    if (matches.length > pageSize) {
      const nav = el('div', '', 'scene-tools catalog-pages');
      const back = button('上一页', () => renderPage(page - 1));
      const more = button('下一页', () => renderPage(page + 1));
      back.disabled = page === 0;
      more.disabled = (page + 1) * pageSize >= matches.length;
      nav.append(back, el('span', (page + 1) + ' / ' + Math.ceil(matches.length / pageSize)), more);
      results.append(nav);
    }
    panel.scrollTop = 0;
  }
  query.oninput = category.onchange = changes.onchange = () => renderPage();
  async function showCatalog(action = 'read') {
    tabs('catalog');
    status.textContent = action === 'refresh' ? '正在同步公开目录…' : '';
    snapshot = await catalog(action);
    status.textContent = snapshot.warning ? snapshot.warning + (snapshot.syncedAt ? ' 已保留上次完整目录。' : '') :
      action === 'clear' ? '已清理公开目录，本地场景未受影响。' : '';
    const tools = el('div', '', 'scene-tools');
    const sync = button('同步目录', () => showCatalog('refresh'), 'scene-go');
    const clear = button('清理缓存', () => {
      tools.replaceChildren(button('确认清理目录', () => showCatalog('clear'), 'scene-delete'),
        button('取消', () => tools.replaceChildren(sync, clear)));
    });
    clear.disabled = !snapshot.syncedAt && !snapshot.warning;
    tools.append(sync, clear);
    const filters = el('div', '', 'scene-tools catalog-filters');
    filters.append(query, category, changes);
    list.replaceChildren(el('p', '仅同步公开作品信息，不下载地图。按来源和分享码匹配本地文件，实际版本以本地为准。'),
      tools, filters, summary, results);
    renderPage();
  }
  const nav = el('nav', '', 'scene-tools');
  function tabs(active) {
    const local = button('本地场景', () => showLocal());
    const online = button('爱收徒公开目录', () => showCatalog());
    local.setAttribute('aria-pressed', String(active === 'local'));
    online.setAttribute('aria-pressed', String(active === 'catalog'));
    nav.replaceChildren(local, online);
  }
  function showLocal(message = '', origin) {
    tabs('local');
    status.textContent = message;
    const tools = el('div', '', 'scene-tools');
    tools.append(source, button('导入 JSON', add, 'scene-go'));
    const items = origin ? localByOrigin.get(origin) : localItems.items;
    list.replaceChildren(el('p', '导入的场景仅供自由训练，不计入个人能力趋势。'), tools);
    if (origin) list.append(button('显示全部本地场景', () => showLocal()));
    if (localItems.skipped) status.textContent += ' 已跳过 ' + localItems.skipped + ' 个损坏、不兼容或超出容量的文件。';
    if (items.length) list.append(...items.map(row));
    else list.append(el('p', '还没有导入场景。选择文件来源，再导入编辑器导出的 v2 场景或本地场景包（最大 8 MB）。', 'scene-empty'));
    panel.scrollTop = 0;
  }
  async function open(message = '') {
    const title = el('header');
    title.append(el('h2', '场景库'), button('返回大厅', () => panel.close()));
    status.textContent = '';
    nav.replaceChildren();
    list.replaceChildren();
    panel.replaceChildren(title, nav, status, list);
    document.body.append(panel);
    panel.showModal();
    localItems = await invoke('list');
    localByOrigin.clear();
    for (const i of localItems.items) {
      if (i.source !== 'ishoutu' || !i.origin) continue;
      if (!localByOrigin.has(i.origin)) localByOrigin.set(i.origin, []);
      localByOrigin.get(i.origin).push(i);
    }
    showLocal(message);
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
