(() => {
  'use strict';
  const invoke = window.__aimDesktop?.sceneLibrary;
  const catalog = window.__aimDesktop?.sceneCatalog;
  const browser = window.__aimWorkshopBrowser;
  if (!invoke || !catalog || !browser || window.__aimScenes) return;
  const { maps, mapName, stats } = browser;
  const el = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  const panel = el('dialog');
  panel.id = 'scene-library';
  panel.setAttribute('aria-label', '玩家创意工坊');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('data-aim-no-translate', '');
  panel.addEventListener('keydown', e => e.stopPropagation());
  panel.addEventListener('close', () => { if (!panel.open) { panel.remove(); generation++; } });
  const status = el('p', '', 'scene-status');
  status.setAttribute('role', 'status');
  const list = el('div', '', 'scene-browser');
  let cards = [], page = 0, back, generation = 0, syncing = false, returning = false;
  function button(text, action, cls) {
    const b = el('button', text, cls);
    b.type = 'button';
    b.onclick = async e => {
      e.stopPropagation();
      if (b.getAttribute('aria-busy') === 'true') return;
      try {
        const result = action();
        if (result instanceof Promise) { b.setAttribute('aria-busy', 'true'); await result; }
      } catch (error) { status.textContent = error.message.split('Error: ').pop(); }
      finally { b.removeAttribute('aria-busy'); }
    };
    return b;
  }
  function select(name, options) {
    const input = el('select');
    input.setAttribute('aria-label', name);
    for (const [key, text] of Object.entries(options)) input.add(new Option(text, key));
    input.onchange = () => render();
    return input;
  }
  const source = select('文件来源', { file: '本地文件', ishoutu: '爱收徒编辑器' });
  source.onchange = null;
  const resume = 'scene-library-return';
  const entry = () => button('场景库', () => open(), 'coach-entry scene-entry');
  window.__aimScenes = {
    entry, open: (mode = '') => open(mode).catch(error => { status.textContent = error.message; }),
    refresh: () => sync('refresh'),
    refreshIfStale,
  };
  // The original community service still owns publishing, downloads, leaderboards and rated runs.
  function originalCommunity() {
    panel.close();
    returning = true;
    try { document.querySelector('.hall-tabs [data-action="tab-pw"]')?.click(); }
    finally { returning = false; }
  }
  document.addEventListener('click', e => {
    if (returning || !e.target.closest?.('.hall-tabs [data-action="tab-pw"]') || e.defaultPrevented) return;
    if (window.__aimCoachRun || document.body.classList.contains('al-training-active')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    window.__aimScenes.open('workshop');
  }, true);
  function refresh(message) {
    sessionStorage.setItem(resume, JSON.stringify({ message, source: source.value }));
    location.reload();
  }
  function free() {
    if (window.__aimPlaylist?.live || window.__aimCoachRun || document.body.classList.contains('al-training-active')) {
      status.textContent = '请先结束当前训练并返回大厅。';
      return false;
    }
    return true;
  }
  const waitFor = async check => {
    for (let attempt = 0; attempt < 60 && panel.open; attempt++) {
      if (check()) return true;
      await new Promise(resolve => setTimeout(resolve, 80));
    }
    return false;
  };
  async function lobby() {
    if (!free()) return false;
    if (window.__aimLobby?.ready()) return true;
    document.querySelector('.hall-tabs [data-ov-free]')?.click();
    if (await waitFor(() => window.__aimLobby?.ready())) return free();
    status.textContent = '大厅尚未就绪，请回到自由训练再试。';
    return false;
  }
  async function add() {
    if (!free()) return;
    const result = await invoke('import', source.value);
    if (!result) return;
    if (result.duplicate) status.textContent = '此版本已在场景库中，无需重复导入。';
    else refresh('已导入，可以开始自由训练。');
  }
  const sources = { builtin: '内置', studio: '编辑器', download: '已下载', import: '已导入', public: '爱收徒玩家', target: '基础小球' };
  const difficulty = { easy: '简单', normal: '一般', hard: '困难', extreme: '极难' };
  const rules = { clicking: '点击', tracking: '跟枪', vandal: '狂徒', phantom: '幻影', operator: '冥驹', guardian: '戍卫' };
  const label = (dict, key) => Object.hasOwn(dict, key) ? dict[key] : key;
  const pageSize = 12;
  const query = el('input');
  query.type = 'search';
  query.placeholder = '搜索地图、作品、作者或分享码';
  query.setAttribute('aria-label', query.placeholder);
  const origin = select('来源', { '': '全部来源', ...sources });
  const category = select('场景类型', { '': '全部作品', map: '地图场景', ball: '小球场景', arena: '其他场地' });
  const change = select('目录变动', { '': '全部变动', new: '本次新增', updated: '本次更新' });
  const mode = select('可玩状态', { '': '全部状态', local: '本地可练', online: '官网作品', unavailable: '暂不可用' });
  const sorting = select('排序', { default: '默认顺序', rating: '玩家评分', playersWeek: '本周游玩人数', plays: '累计游玩次数', updated: '最近更新' });
  const map = select('地图', { '': '全部地图', ...maps });
  const level = select('难度', { '': '全部难度', ...difficulty });
  const grid = el('div', '', 'scene-grid');
  const pages = el('div', '', 'scene-tools catalog-pages');
  const count = el('p', '', 'scene-count');
  const syncTime = el('span');
  const tabs = el('nav', '', 'scene-tabs');
  tabs.setAttribute('aria-label', '作品类型');
  const detail = el('section', '', 'scene-detail');
  const syncButton = button('同步爱收徒', () => sync('refresh'), 'scene-sync scene-go');
  const clear = button('清理目录缓存', () => clear.replaceWith(confirmClear, cancelClear));
  function resetClear() { confirmClear.replaceWith(clear); cancelClear.remove(); }
  const confirmClear = button('确认清理目录', () => sync('clear'), 'scene-delete');
  const cancelClear = button('取消', resetClear);
  const inLobby = code => !!document.querySelector('.al-wk-card[data-share-code="' + code + '"] .al-wk-split-go');
  function artwork(item) {
    const art = el('span', '', 'scene-art');
    const id = item.mapId;
    if (Object.hasOwn(maps, id)) {
      const image = el('img');
      image.alt = '';
      image.src = id.startsWith('aimrush') ? '/local/loading/maps/aimrush.cover.webp' :
        id === 'fastreflex' ? '/local/loading/maps/fastaim.cover.webp' : '/aim-maps/' + id + '.cover.webp';
      image.onerror = () => image.remove();
      art.append(image);
    } else {
      // Decorative dots distinguish target cards without claiming a gameplay preview.
      art.dataset.pattern = String(parseInt(item.code.slice(0,2), 16) % 4);
      const dots = el('span', '', 'scene-dots');
      dots.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 5; i++) {
        const dot = el('i');
        dot.style.left = (15 + parseInt(item.code.slice(i*2,i*2+2),16) % 73) + '%';
        dot.style.top = (20 + parseInt(item.code.slice(i*2+2,i*2+4),16) % 50) + '%';
        dots.append(dot);
      }
      art.append(dots);
    }
    art.append(el('b', mapName(item)), el('small', 'NO.' + item.code.slice(0,6).toUpperCase(), 'scene-code'));
    return art;
  }
  function sceneCard(card) {
    const { state, match: item, publicItem: pub } = card;
    const tile = button('', () => showDetail(card, tile), 'scene-tile');
    tile.dataset.code = item.code;
    const art = artwork(item);
    art.append(el('span', mode.querySelector('option[value="' + state + '"]').textContent, 'scene-badge is-' + state));
    if (pub?.change) art.append(el('em', pub.change === 'new' ? '新增' : '更新'));
    const title = item.title || item.name || '未命名场景';
    const seconds = item.seconds || item.facts?.duration;
    const tags = [sources[item.source || (item.official ? 'target' : 'public')], label(difficulty, item.difficulty),
      seconds && (seconds + ' 秒'), item.authorName || item.author].filter(Boolean);
    tile.title = title;
    tile.append(art, el('strong', title), el('small', tags.join(' · '), 'scene-meta'));
    const bar = el('span', '', 'scene-metrics');
    if (pub) {
      const d = stats(pub);
      const stars = el('span', '★ ' + d.rating, 'scene-rating');
      stars.title = d.votes + ' 人评分';
      if (pub.ratingCount != null) stars.append(el('i', ' (' + d.votes + ')'));
      const people = el('span', '本周 ' + d.people + ' 人');
      const plays = el('span', '累计 ' + d.plays + ' 次');
      bar.append(stars);
      if (pub.playersWeek != null) bar.append(people);
      bar.append(plays);
    } else {
      bar.append(el('span', label(rules, item.scoring) || '自由训练'), el('span', label(rules,item.weapon) || '—'),
        el('span', item.review === 'baseline' ? '教练基准' : item.review === 'practice' ? '教练练习' : '本机项目'));
    }
    tile.append(bar);
    return tile;
  }
  const filters = () => ({ mode: mode.value, origin: origin.value, query: query.value, category: category.value,
    change: change.value, map: map.value, difficulty: level.value, sort: sorting.value });
  function resetFields() {
    for (const field of [query, origin, category, mode, change, map, level]) field.value = '';
    sorting.value = 'default';
  }
  function reset() { resetFields(); render(); }
  for (const option of category.options) {
    const btn = button(option.text, () => {
      category.value = option.value;
      if (option.value !== 'map') map.value = '';
      render();
    });
    btn.dataset.category = option.value;
    tabs.append(btn);
  }
  map.onchange = () => { if (map.value) category.value = 'map'; render(); };
  function render(next = 0) {
    const options = filters();
    const matches = browser.results(cards, options);
    for (const btn of tabs.children) btn.setAttribute('aria-pressed', String(btn.dataset.category === category.value));
    const total = Math.ceil(matches.length / pageSize);
    page = Math.max(0, Math.min(next, total - 1));
    count.textContent = '共 ' + matches.length + ' 件　·　' + matches.filter(c => c.state === 'local').length + ' 件本地可练';
    grid.replaceChildren(...matches.slice(page * pageSize, (page + 1) * pageSize).map(sceneCard));
    if (!matches.length) grid.append(el('p', '没有匹配作品。可重置筛选或同步爱收徒目录。', 'scene-empty'));
    pages.replaceChildren();
    if (total > 1) {
      const prev = button('上一页', () => render(page - 1));
      const more = button('下一页', () => render(page + 1));
      prev.disabled = page === 0;
      more.disabled = page + 1 === total;
      pages.append(prev, el('span', (page + 1) + ' / ' + total), more);
    }
    panel.scrollTop = 0;
  }
  query.oninput = () => render();
  function facts(fields) {
    const dl = el('dl');
    for (const [key, value] of fields) {
      const pair = el('div');
      pair.append(el('dt', key), el('dd', value === '' || value == null ? '未知' : String(value)));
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
      if (!await lobby()) return;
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
  function analyze(item) {
    return button('让 AI 分析此项目', () => {
      window.__aimCoach.openAnalysis({ code: item.code, name: item.title || item.name, source: item.source || 'ishoutu' });
    }, 'scene-analyze');
  }
  function versionPanel(item) {
    const section = el('article');
    const tools = el('div', '', 'scene-tools');
    const playable = item.source === 'target' || !window.__aimLobby?.ready() || inLobby(item.code);
    section.append(el('h3', item.name || '未命名场景'));
    section.append(el('p', `${playable ? '本地可练' : '大厅未加载'}　·　${reviews[item.review]}`, 'scene-review'));
    if (item.description) section.append(el('p', item.description));
    section.append(facts([['来源', sources[item.source]], ['作者', item.author], ['场地', mapName(item)],
      ['内容版本', item.hash.slice(0, 8)], ['默认时长', item.seconds && `${item.seconds} 秒`],
      ['默认武器', label(rules, item.weapon)], ['计分方式', label(rules, item.scoring)],
      ['移动', item.movable === null ? '' : item.movable ? '允许移动' : '固定站位'],
      ['文件难度', label(difficulty, item.difficulty)], ['原编号', item.origin], ['本地编号', item.code]]));
    const play = button(item.source === 'target' ? '在小球工坊训练' : '自由训练', async () => {
      if (!free()) return;
      const [current] = await invoke('versions', [item.code]);
      if (!panel.open || current?.source !== item.source || current.hash !== item.hash) {
        status.textContent = '版本已变更或不可用，请重新打开工坊选择。';
        return;
      }
      if (item.source === 'target') {
        document.querySelector('.hall-tabs [data-action="tab-ball"]')?.click();
        const ready = await waitFor(() => document.querySelector('.tw-root') &&
          window.__aimTWApi?.state?.().items?.some(i => i.shareCode === item.code && i.doc === 'ready'));
        if (!ready || !free()) { status.textContent = '请在小球工坊中检查此练习是否可用。'; return; }
        panel.close();
        window.__aimTWApi.play(item.code);
        return;
      }
      if (!await lobby()) return;
      if (window.__aimLobby.start(item.code)) panel.close();
      else status.textContent = '大厅未找到对应版本，请检查场景文件。';
    }, 'scene-go');
    const actions = playable ? [play] : [el('span', '当前大厅未加载此版本')];
    if (playable && item.source !== 'target' && window.__aimPlaylist) {
      actions.push(button('加入训练清单', () => playlistPicker(item, tools, actions)));
    }
    actions.push(analyze(item));
    if (item.source === 'import') {
      actions.push(button('导出', async () => {
        if (await invoke('export', item.code)) status.textContent = '已导出原始 JSON 文件。';
      }), button('移除', () => {
        if (!free()) return;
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
      if (!status.textContent) status.textContent = previous;
      detail.replaceWith(list);
      if (pendingRefresh) {
        pendingRefresh = false;
        load(status.textContent, page).catch(showError);
      } else {
        tile.focus({ preventScroll: true });
        panel.scrollTop = top;
      }
    };
    const close = button('‹ 返回结果', back);
    detail.replaceChildren(close, artwork(pub || versions[0]));
    if (pub) {
      const metric = stats(pub);
      const fields = [['来源', pub.official ? '爱收徒 · 基础小球' : '爱收徒 · 玩家作品'],
        ['玩家评分', metric.rating === '—' ? '暂无评分' : metric.rating + ' / 5'], ['评分人数', metric.votes],
        ['本周游玩人数', metric.people], ['累计游玩次数', metric.plays], ['分享码', pub.code]];
      if (!pub.official) fields.push(['作者', pub.authorName], ['公开版本', 'v' + pub.version], ['难度', label(difficulty, pub.difficulty)]);
      if (pub.updatedTime) fields.push(['更新日期', pub.updatedTime]);
      if (pub.facts?.duration) fields.push(['默认时长', pub.facts.duration + ' 秒']);
      if (pub.facts?.weapon) fields.push(['武器', label(rules, pub.facts.weapon)]);
      if (pub.facts?.scoring) fields.push(['计分', label(rules, pub.facts.scoring)]);
      detail.append(el('h3', pub.title), facts(fields));
      if (!pub.official || !versions.length) {
        const controls = el('div', '', 'scene-tools');
        const link = el('a', '在爱收徒打开 ↗', 'scene-external');
        link.href = pub.official ? 'https://ishoutu.cn/aim' : 'https://ishoutu.cn/aim?pw=' + pub.code;
        link.target = '_blank'; link.rel = 'noopener noreferrer';
        controls.append(link, button('复制分享码', async () => {
          await navigator.clipboard.writeText(pub.code);
          status.textContent = '已复制完整分享码。';
        }), button('导入本机 JSON', () => { source.value = 'ishoutu'; return add(); }), analyze(pub));
        detail.append(controls);
      }
    }
    if (!versions.length) detail.append(el('p', '本机尚无此作品。玩家作品需登录爱收徒游玩，导入对应的场景文件后可在本机训练。', 'scene-empty'));
    else {
      if (pub) detail.append(el('p', '官网数据用于选图，训练按下方本机版本和大厅设置进行。'));
      detail.append(...versions.map(versionPanel));
    }
    list.replaceWith(detail);
    panel.scrollTop = 0;
    close.focus({ preventScroll: true });
  }
  panel.addEventListener('cancel', e => {
    if (back) { e.preventDefault(); back(); }
  });
  let pendingRefresh = false, lastAttempt = 0;
  function refreshIfStale(data) {
    if (!data || data.warning || Date.now() - lastAttempt < 60000) return;
    if (data.targetSyncedAt && Date.now() - Math.min(data.syncedAt, data.targetSyncedAt) < 6 * 3600000) return;
    return sync('refresh');
  }
  const showError = error => { status.textContent = error.message.split('Error: ').pop(); };
  async function load(message, next = 0) {
    const token = ++generation;
    const data = await invoke('workshop');
    if (!panel.open || token !== generation) return;
    if (back) { pendingRefresh = true; return; }
    cards = data.cards;
    const active = new Set([...document.querySelectorAll('.al-wk-card[data-share-code] .al-wk-split-go')]
      .map(b => b.closest('.al-wk-card').dataset.shareCode));
    for (const card of cards) card.state = !card.versions.length ? 'online' :
      card.versions.some(i => i.source === 'target' || !window.__aimLobby?.ready() || active.has(i.code)) ? 'local' : 'unavailable';
    status.textContent = [message || data.warning, data.skipped ? '已跳过 ' + data.skipped + ' 个无效文件。' : ''].filter(Boolean).join(' ');
    syncTime.textContent = data.syncedAt ? '上次同步 ' + new Date(data.syncedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '尚未同步官网';
    clear.disabled = syncing || (!data.syncedAt && !data.warning);
    render(next);
    return data;
  }
  async function sync(action) {
    if (syncing) return;
    if (confirmClear.isConnected) resetClear();
    syncing = true;
    lastAttempt = Date.now();
    syncButton.disabled = clear.disabled = true;
    syncButton.textContent = action === 'refresh' ? '同步中…' : '清理中…';
    try {
      const data = await catalog(action);
      const message = data.warning ? data.warning + (data.syncedAt ? ' 已保留上次完整目录。' : '') :
        action === 'clear' ? '已清理官网目录，本地场景仍可用。' :
        '已同步 ' + data.items.length + ' 件玩家作品和 ' + data.targets.length + ' 个基础小球项目。' + (data.targetWarning || '');
      window.dispatchEvent(new CustomEvent('aim-workshop-catalog-updated', { detail: data }));
      if (panel.open) {
        if (back) { status.textContent = message; pendingRefresh = true; }
        else await load(message, page);
      }
      clear.disabled = !data.syncedAt && !data.warning;
      return data;
    } finally {
      syncing = false;
      syncButton.disabled = false;
      syncButton.textContent = '同步爱收徒';
    }
  }
  async function open(which = '', message = '') {
    if (panel.open) return;
    back = null;
    pendingRefresh = false;
    resetFields();
    if (which === 'ball') category.value = 'ball';
    if (which === 'workshop' || which === 'ball') sorting.value = 'playersWeek';
    if (message) origin.value = 'import';
    if (confirmClear.isConnected) resetClear();
    const title = el('header');
    const heading = el('div', '', 'scene-heading');
    heading.append(el('h2', '玩家创意工坊'), el('span', '场景库 · 地图与小球训练'));
    const actions = el('div', '', 'scene-tools scene-actions');
    actions.append(syncTime, syncButton, button('社区与排行', originalCommunity, 'scene-original'),
      button('返回大厅', () => panel.close(), 'scene-close'));
    title.append(heading, actions);
    const categories = el('div', '', 'scene-tools scene-categories');
    categories.append(tabs, count, sorting);
    const filters = el('div', '', 'scene-tools scene-filters');
    filters.append(query, origin, mode, map, level, change, button('重置', reset));
    const files = el('div', '', 'scene-tools scene-files');
    files.append(source, button('导入 JSON', add), clear, el('small', '官网统计仅供选图。导入和自由训练不计入个人测评。'));
    grid.replaceChildren(); count.textContent = ''; pages.replaceChildren();
    status.textContent = '正在读取场景…';
    list.replaceChildren(categories, filters, grid, pages, files);
    panel.replaceChildren(title, status, list);
    document.body.append(panel);
    panel.showModal();
    const data = await load(message);
    if (which) refreshIfStale(data)?.catch(showError);
  }
  if (sessionStorage.getItem(resume)) {
    const timer = setInterval(() => {
      if (!window.__aimLobby?.ready()) return;
      clearInterval(timer);
      const data = JSON.parse(sessionStorage.getItem(resume));
      sessionStorage.removeItem(resume);
      source.value = data.source;
      open('', data.message).catch(showError);
    }, 150);
    setTimeout(() => clearInterval(timer), 30000);
  }
})();
