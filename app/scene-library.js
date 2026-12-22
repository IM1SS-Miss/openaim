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
  panel.addEventListener('close', () => { if (!panel.open) panel.remove(); });
  const status = el('p');
  status.setAttribute('role', 'status');
  const list = el('div', '', 'scene-browser');
  let busy = false;
  function button(text, action, cls) {
    const b = el('button', text, cls);
    b.type = 'button';
    b.onclick = async e => {
      e.stopPropagation();
      if (busy) return;
      busy = true;
      try {
        const result = action();
        if (result instanceof Promise) await result;
      }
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
  window.__aimScenes = { entry, open: () => open().catch(error => { status.textContent = error.message; }) };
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
  const sources = { builtin: '内置', studio: '编辑器', download: '已下载', import: '已导入', public: '爱收徒' };
  const maps = { infinity: '幽邃地窟', ascent: '亚海悬城', duality: '源工重镇', rook: '盐海矿镇', triad: '隐世修所',
    jam: '莲华古城', bonsai: '霓虹町', plummet: '天枢云阙', port: '森寒冬港', canyon: '裂变峡谷', pitt: '深海明珠',
    juliett: '日落之城', aimrush1: 'Aim Rush 1', aimrush2: 'Aim Rush 2', fastreflex: 'Aim Reflex' };
  const difficulty = { easy: '简单', normal: '一般', hard: '困难', extreme: '极难' };
  const rules = { clicking: '点击', tracking: '跟枪', vandal: '狂徒', phantom: '幻影', operator: '冥驹', guardian: '戍卫' };
  const label = (dict, key) => Object.hasOwn(dict, key) ? dict[key] : key;
  const mapName = item => label(maps, item.mapId) || (item.category === 'ball' ? '小球场景' : '训练场');
  const pageSize = 12;
  const query = el('input');
  query.type = 'search';
  query.placeholder = '搜索地图、作品、作者或分享码';
  query.setAttribute('aria-label', query.placeholder);
  function select(name, options) {
    const input = el('select');
    input.setAttribute('aria-label', name);
    for (const [key, text] of Object.entries(options)) input.add(new Option(text, key));
    input.onchange = () => render();
    return input;
  }
  const origin = select('来源', { '': '全部来源', ...sources });
  const category = select('场景类型', { '': '全部类型', map: '地图场景', ball: '小球场景', arena: '其他场地' });
  const change = select('目录变动', { '': '全部变动', new: '本次新增', updated: '本次更新' });
  const mode = select('可玩状态', { '': '全部状态', local: '本地可练', online: '仅目录', unavailable: '暂不可用' });
  const grid = el('div', '', 'scene-grid');
  const pages = el('div', '', 'scene-tools catalog-pages');
  const count = el('p', '', 'scene-count');
  const syncTime = el('span');
  const detail = el('section', '', 'scene-detail');
  const clear = button('清理缓存', () => {
    clear.replaceWith(confirmClear, cancelClear);
  });
  function resetClear() { confirmClear.replaceWith(clear); cancelClear.remove(); }
  const confirmClear = button('确认清理目录', () => sync('clear'), 'scene-delete');
  const cancelClear = button('取消', resetClear);
  let cards = [], page = 0, back;
  const inLobby = code => !!document.querySelector(`.al-wk-card[data-share-code="${code}"] .al-wk-split-go`);
  function artwork(item) {
    const art = el('span', '', 'scene-art');
    const id = item.mapId;
    if (Object.hasOwn(maps, id)) {
      const image = el('img');
      image.alt = '';
      image.src = id.startsWith('aimrush') ? '/local/loading/maps/aimrush.cover.webp' :
        id === 'fastreflex' ? '/local/loading/maps/fastaim.cover.webp' : `/aim-maps/${id}.cover.webp`;
      image.onerror = () => image.remove();
      art.append(image);
    }
    art.append(el('b', mapName(item)));
    return art;
  }
  function sceneCard(card) {
    const { state } = card;
    const item = card.match;
    const tile = button('', () => showDetail(card, tile), 'scene-tile');
    const art = artwork(item);
    art.append(el('span', mode.querySelector(`option[value="${state}"]`).textContent, `scene-badge is-${state}`));
    if (item.change) art.append(el('em', item.change === 'new' ? '新增' : '更新'));
    const title = item.title || item.name || '未命名场景';
    const tags = [sources[item.source || 'public'], label(difficulty, item.difficulty),
      item.seconds && `${item.seconds} 秒`, item.authorName || item.author].filter(Boolean);
    tile.title = title;
    tile.append(art, el('strong', title), el('small', tags.join(' · ')));
    return tile;
  }
  function reset() {
    for (const field of [query, origin, category, mode, change]) field.value = '';
    render();
  }
  function render(next = 0) {
    const term = query.value.trim().toLowerCase();
    const matches = cards.filter(card => {
      const { publicItem: pub, versions, state } = card;
      if (mode.value && state !== mode.value) return false;
      if (change.value && pub?.change !== change.value) return false;
      card.match = [pub, ...versions].find(i => {
        if (!i || (origin.value && origin.value !== (i.source || 'public'))) return false;
        if (category.value && category.value !== (i.category || (i.mapId ? 'map' : 'arena'))) return false;
        return !term || [i.title, i.name, i.author, i.authorName, i.code, i.origin, i.mapId, mapName(i)]
          .some(v => v?.toLowerCase().includes(term));
      });
      return !!card.match;
    });
    const total = Math.ceil(matches.length / pageSize);
    page = Math.max(0, Math.min(next, total - 1));
    count.textContent = `共 ${matches.length} 件　·　${matches.filter(c => c.state === 'local').length} 件本地可练`;
    grid.replaceChildren(...matches.slice(page * pageSize, (page + 1) * pageSize).map(sceneCard));
    if (!matches.length) grid.append(el('p', '没有匹配作品。可重置筛选或同步爱收徒目录。', 'scene-empty'));
    pages.replaceChildren();
    if (total > 1) {
      const prev = button('上一页', () => render(page - 1));
      const more = button('下一页', () => render(page + 1));
      prev.disabled = page === 0;
      more.disabled = page + 1 === total;
      pages.append(prev, el('span', `${page + 1} / ${total}`), more);
    }
    panel.scrollTop = 0;
  }
  query.oninput = () => render();
  function facts(fields) {
    const dl = el('dl');
    for (const [key, value] of fields) {
      const pair = el('div');
      pair.append(el('dt', key), el('dd', value || '未知'));
      dl.append(pair);
    }
    return dl;
  }
  const reviews = {
    baseline: '教练基准 · 文件与规则符合初测、复测要求',
    practice: '教练练习 · 文件与规则符合练习要求，不用于测评',
    changed: '暂不符合教练要求 · 文件或规则与审核版本不一致',
    unreviewed: '仅供自由训练 · 此版本未通过本地教练审核',
  };
  function playlistPicker(item, tools, actions) {
    const playlist = window.__aimPlaylist;
    const target = el('select');
    target.setAttribute('aria-label', '选择训练清单');
    const lists = playlist.lists();
    for (const p of lists) target.add(new Option(p.name, p.id));
    target.add(new Option('＋ 新建训练清单', ''));
    const cancel = button('取消', () => tools.replaceChildren(...actions));
    const message = el('span');
    message.setAttribute('role', 'status');
    const save = button('确认加入', async () => {
      if (!available()) return;
      try {
        const p = await playlist.addVersion(item, target.value);
        message.textContent = `已加入「${p.name}」`;
        tools.replaceChildren(message, button('查看清单', () => {
          panel.close();
          playlist.open(p.id);
        }, 'scene-go'), button('完成', () => tools.replaceChildren(...actions)));
      } catch (error) { message.textContent = error.message; }
    }, 'scene-go');
    tools.replaceChildren(target, save, cancel, message);
    target.focus();
  }
  function versionPanel(item) {
    const section = el('article');
    const tools = el('div', '', 'scene-tools');
    const playable = inLobby(item.code);
    section.append(el('h3', item.name || '未命名场景'));
    section.append(el('p', `${playable ? '本地可练' : '大厅未加载'}　·　${reviews[item.review]}`, 'scene-review'));
    if (item.description) section.append(el('p', item.description));
    section.append(facts([['来源', sources[item.source]], ['作者', item.author], ['场地', label(maps, item.mapId)],
      ['内容版本', item.hash.slice(0, 8)], ['默认时长', item.seconds && `${item.seconds} 秒`],
      ['默认武器', label(rules, item.weapon)], ['计分方式', label(rules, item.scoring)],
      ['移动', item.movable === null ? '' : item.movable ? '允许移动' : '固定站位'],
      ['文件难度', label(difficulty, item.difficulty)], ['原编号', item.origin], ['本地编号', item.code]]));
    const play = button('自由训练', async () => {
      if (!available()) return;
      const [current] = await invoke('versions', [item.code]);
      if (current?.source === item.source && current.hash === item.hash && window.__aimLobby.start(item.code)) panel.close();
      else status.textContent = '版本已变更或不可用，请重新打开工坊选择。';
    }, 'scene-go');
    const actions = playable ? [play] : [el('span', '当前大厅未加载此版本')];
    if (playable && window.__aimPlaylist) {
      actions.push(button('加入训练清单', () => playlistPicker(item, tools, actions)));
    }
    if (item.source === 'import') {
      actions.push(button('导出', async () => {
        if (await invoke('export', item.code)) status.textContent = '已导出原始 JSON 文件。';
      }), button('移除', () => {
        if (!available()) return;
        tools.replaceChildren(button('确认移除', async () => {
          await invoke('remove', item.code);
          refresh('已移除此版本，原文件和历史成绩保留。');
        }, 'scene-delete'), button('取消', () => tools.replaceChildren(...actions)));
      }));
    }
    tools.append(...actions);
    section.append(tools);
    return section;
  }
  function showDetail({ publicItem: pub, versions }, tile) {
    const top = panel.scrollTop;
    const previous = status.textContent;
    status.textContent = '';
    back = () => {
      back = null;
      status.textContent = previous;
      detail.replaceWith(list);
      tile.focus({ preventScroll: true });
      panel.scrollTop = top;
    };
    const close = button('‹ 返回结果', back);
    detail.replaceChildren(close, artwork(pub || versions[0]));
    if (pub) {
      detail.append(el('h3', pub.title), facts([['来源', '爱收徒'], ['作者', pub.authorName],
        ['公开版本', 'v' + pub.version], ['公开难度', label(difficulty, pub.difficulty)],
        ['分享码', pub.code], ['最近更新', pub.updatedTime]]));
      detail.append(el('p', '公开标签和人气仅供选图，不能证明训练效果或教练资格。'));
    }
    if (!versions.length) detail.append(el('p', '仅目录 · 未安装场景文件，训练条件未知。导入对应 JSON 后才能开练或加入清单。', 'scene-empty'));
    else {
      detail.append(el('p', '以下为本地文件的默认条件，实练以大厅设置为准。自由训练和手动清单不计入教练评估或计划。'));
      detail.append(...versions.map(versionPanel));
    }
    list.replaceWith(detail);
    panel.scrollTop = 0;
    close.focus({ preventScroll: true });
  }
  panel.addEventListener('cancel', e => {
    if (back) { e.preventDefault(); back(); }
  });
  async function load(message) {
    const data = await invoke('workshop');
    cards = data.cards;
    const active = new Set([...document.querySelectorAll('.al-wk-card[data-share-code] .al-wk-split-go')]
      .map(b => b.closest('.al-wk-card').dataset.shareCode));
    for (const card of cards) card.state = !card.versions.length ? 'online' :
      card.versions.some(i => active.has(i.code)) ? 'local' : 'unavailable';
    status.textContent = [message || data.warning, data.skipped ? `已跳过 ${data.skipped} 个无效文件。` : ''].filter(Boolean).join(' ');
    syncTime.textContent = data.syncedAt ? '上次同步 ' + new Date(data.syncedAt).toLocaleString('zh-CN') : '尚未同步爱收徒目录';
    clear.disabled = !data.syncedAt && !data.warning;
    render();
  }
  async function sync(action) {
    if (confirmClear.isConnected) resetClear();
    status.textContent = action === 'refresh' ? '正在同步公开目录…' : '';
    const data = await window.__aimDesktop.sceneCatalog(action);
    if (!data.warning) {
      origin.value = action === 'refresh' ? 'public' : '';
      query.value = mode.value = change.value = category.value = '';
    }
    await load(data.warning ? data.warning + (data.syncedAt ? ' 已保留上次完整目录。' : '') :
      action === 'clear' ? '公开目录已清理，本地场景已保留。' : `已同步 ${data.items.length} 件公开作品。`);
  }
  async function open(message = '') {
    if (panel.open) return;
    back = null;
    const title = el('header');
    grid.replaceChildren();
    count.textContent = '';
    pages.replaceChildren();
    title.append(el('h2', '场景库'), button('返回大厅', () => panel.close()));
    const actions = el('div', '', 'scene-tools scene-actions');
    actions.append(source, button('导入 JSON', add, 'scene-go'), button('同步爱收徒目录', () => sync('refresh')), clear, syncTime);
    const filters = el('div', '', 'scene-tools scene-filters');
    filters.append(query, origin, mode, category, change, button('重置', reset));
    status.textContent = '正在读取场景…';
    list.replaceChildren(actions, filters, count, grid, pages, el('small', '导入场景仅供自由训练，不计入个人能力趋势。'));
    panel.replaceChildren(title, status, list);
    document.body.append(panel);
    panel.showModal();
    if (message) {
      query.value = category.value = mode.value = change.value = '';
      origin.value = 'import';
    }
    await load(message);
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
