(() => {
  'use strict';
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const number = n => Number.isFinite(n) && n >= 0;
  const median = list => {
    if (!list.length) return null;
    const sorted = list.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return (sorted[mid] + sorted[(sorted.length - 1) >> 1]) / 2;
  };

  function nativeSummary(record, counters, aided) {
    const { nativeShots: c, shots, hits } = counters;
    if (!record?.id || !record.shareCode || !c) return null;
    const { samples, ticks } = c;
    const valid = count(shots) && count(hits) && hits <= shots && Array.isArray(samples) &&
      samples.length === shots && (ticks == null || (Array.isArray(ticks) && ticks.length === shots)) &&
      samples.every((s, i) => count(s?.tick) && (!i || samples[i - 1].tick < s.tick) &&
        (ticks == null || ticks[i] === s.tick) && number(s.movement) && number(s.firing) &&
        number(s.movement + s.firing));
    const detailed = valid && c.version === 1 && samples.every(s =>
      number(s.speed) && typeof s.hit === 'boolean' && typeof s.first === 'boolean' &&
      (!s.hit || (['head', 'body', 'legs', 'sphere'].includes(s.part) && count(s.target) && count(s.born)))) &&
      samples.filter(s => s.hit).length === hits;
    const rows = valid ? samples.slice(0, 1024).map(s => ({ tick: s.tick, movement: s.movement,
      firing: s.firing, spread: s.movement + s.firing, ...(detailed ? { speed: s.speed, first: s.first,
        hit: s.hit, part: s.part, target: s.target, born: s.born } : {}) })) : [];
    const first = detailed ? samples.filter(s => s.first) : [];
    return { native: true, id: record.id, shareCode: record.shareCode, sceneHash: record.sceneHash,
      shots, hits, valid, rows, detailed, noFire: c.noFire, aided: !!(aided || c.aided || record.preaimAided),
      movement: detailed ? { sampled: shots, releases: first.length, rolling: first.filter(s => s.speed > 0).length,
        hits: first.filter(s => s.hit).length } : undefined };
  }

  function summarize(record, counters, preaim, aided) {
    if (counters?.native) return nativeSummary(record, counters, aided);
    const c = counters?.coach;
    if (!record?.id || !record.shareCode || !c) return null;
    const { shots, hits, covered, frames } = counters;
    const rows = c.rows;
    const valid = count(shots) && count(hits) && hits <= shots && Array.isArray(rows) &&
      rows.length === Math.min(1024, shots) && rows.every(r => typeof r?.hit === 'boolean') &&
      rows.filter(r => r.hit).length <= hits && rows.filter(r => !r.hit).length <= shots - hits;
    const data = { id: record.id, shareCode: record.shareCode, sceneHash: record.sceneHash,
      weapon: typeof c.weapon === 'string' ? c.weapon : null, aided: !!aided || !!record.preaimAided, noFire: c.noFire === true,
      shots, hits, rows: valid ? rows : [], valid, tickSeconds: c.tickSeconds };
    data.cageFallback = c.cageFallback === true;
    if ((count(counters.flashesFaced) && counters.flashesFaced > 0) || c.affectedTicks > 0) {
      const timed = count(c.affectedTicks) && number(c.tickSeconds) && c.tickSeconds > 0;
      data.vision = {
        faced: count(counters.flashesFaced) ? counters.flashesFaced : null,
        blinded: count(counters.flashesBlinded) && counters.flashesBlinded <= counters.flashesFaced ? counters.flashesBlinded : null,
        seconds: timed ? c.affectedTicks * c.tickSeconds : null,
      };
    }
    if (c.scoring === 'tracking') {
      const ok = count(frames) && count(covered) && covered <= frames && frames > 0;
      data.tracking = ok ? { frames, covered, pct: 100 * covered / frames } : {};
    }
    if (Array.isArray(preaim?.encounters)) {
      const usable = [], delays = [];
      const excluded = {};
      const skip = key => { excluded[key] = (excluded[key] || 0) + 1; };
      for (const e of preaim.encounters) {
        if (e?.skip) {
          const kind = e.skip.kind;
          skip(['blind', 'air', 'busy', 'together'].includes(kind) ? kind : 'other');
        } else if (!number(e?.totalDeg) || e.totalDeg > 180) skip('invalid');
        else {
          usable.push(e.totalDeg);
          if (number(e.hitMs)) delays.push(e.hitMs);
        }
      }
      data.aim = { total: preaim.encounters.length, valid: usable.length, angle: median(usable),
        delay: median(delays), hitCount: delays.length, excluded };
    }
    if (valid && rows.length === shots) {
      const sampled = rows.filter(r => number(r.speed));
      const first = sampled.filter(r => r.first === true);
      data.movement = { sampled: sampled.length, releases: first.length,
        rolling: first.filter(r => r.speed > 0).length, hits: first.filter(r => r.hit).length };
    }
    return data;
  }

  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') {
    module.exports = { summarize };
    return;
  }
  if (window.__aimRoundEvidence) return;
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  function show(data, owner) {
    const dialog = el('dialog');
    dialog.id = 'aim-round-evidence';
    dialog.setAttribute('aria-label', '本轮证据');
    const close = el('button', '关闭 ×');
    close.type = 'button';
    close.onclick = () => dialog.close();
    const head = el('header');
    head.append(el('strong', '本轮证据'), close);
    const body = el('div', null, 'evidence-body');
    dialog.append(head, body);
    const note = (text, cls) => body.append(el('p', text, cls));
    const title = text => body.append(el('h3', text));
    const limited = [];
    if (!data.eligible || data.aided) limited.push('辅助、设置或计时条件未通过检查');
    if (data.weapon === 'mixed') limited.push('本轮混用武器');
    if (!data.sceneHash) limited.push('缺少场景版本');
    note((data.native ? '原生训练' : data.noFire ? '无枪跟练' : data.weapon === 'mixed' ? '混用武器' :
      data.weapon?.toUpperCase() || '武器未记录') + ' · 未手动归档的明细离开结算后清除');
    if (window.__aimDesktop?.archiveRound && !limited.length && !data.noFire && !data.tracking && data.valid &&
        data.shots > 0 && data.rows.length === data.shots) {
      const save = el('button', '保存逐枪记录到本机专项档案');
      save.type = 'button';
      save.onclick = async () => {
        save.disabled = true;
        try { save.textContent = await window.__aimDesktop.archiveRound(data) ? '已保存，可在枪法专项查看' : '本轮已归档'; }
        catch { save.textContent = '保存失败，请核对记录或重试'; save.disabled = false; }
      };
      body.append(save);
    }
    if (limited.length) note(limited.join(' · ') + '。仅供回看，请勿与其他轮次比较。', 'evidence-warn');
    else note('比较时请保持相同引擎、场景版本、武器、时长和设置。');
    if (data.cageFallback) note('本轮 Web 训练用球形烟雾代替烟笼，保留时长。遮挡范围与编辑器里的圆柱预览不同。', 'evidence-warn');
    if (data.vision) {
      const { faced, blinded, seconds } = data.vision;
      title('闪光与视野受限');
      if (faced && blinded != null) note('遇到闪光 ' + faced + ' 次，其中 ' + blinded + ' 次达到计分器的致盲标准。');
      note(seconds == null ? '采样不连续，无法核对受限时长。' :
        '实际受限 ' + seconds.toFixed(2) + ' 秒 · 按本轮致盲或近视状态计时，重叠时段只计一次。');
    }
    const track = data.tracking;
    if (track) {
      title('跟枪覆盖');
      if (track.frames) {
        note(track.pct.toFixed(1) + '% · 准星覆盖目标 ' + track.covered + ' / ' + track.frames + ' 个计分帧');
        note('按计分器采样，连续帧之间存在关联。' + (data.noFire ? '无枪模式只统计覆盖。' : '只统计计分器记录的射击帧。'));
        if (track.covered < track.frames) note('下轮保持相同速度，留意目标换向时准星是否离开目标，再核对覆盖率。');
      } else note('缺少有效计分帧，无法计算覆盖率。', 'evidence-warn');
    }
    const aim = data.aim;
    if (aim) {
      title('预瞄相遇');
      note('有效相遇 ' + aim.valid + ' / ' + aim.total + ' 次' +
        (aim.angle == null ? '' : ' · 初见时准星与头部角差中位数 ' + aim.angle.toFixed(2) + '°'));
      if (aim.valid < 3) note('有效相遇不足 3 次，样本不足。', 'evidence-warn');
      else note('下轮沿同一路线，出掩体前先把准星放在预计头部高度，再核对初见角差。');
      const reasons = { blind: '致盲', air: '腾空', busy: '正在交战', together: '同时出现', invalid: '角差无效', other: '其他' };
      const skipped = Object.entries(aim.excluded).map(([key, n]) => reasons[key] + ' ' + n);
      if (skipped.length) note('已排除 ' + skipped.join(' · '));
      if (aim.hitCount) note('从初见到首次命中的中位时间 ' + Math.round(aim.delay) + ' ms · 有时间记录 ' +
        aim.hitCount + ' / ' + aim.valid + ' 次。该时间包含瞄准与射击过程。');
      else note('没有可核对的首次命中时间。');
    }
    if (data.native && data.noFire) note('本轮为无枪跟练，未记录射击散布。');
    if (!data.noFire) {
      title('逐枪记录');
      if (!data.valid) note('逐枪记录与结算计数不一致，无法复核。', 'evidence-warn');
      else if (!data.shots) note('本轮未开枪。');
      else if (data.native) {
        note('命中 ' + data.hits + ' / ' + data.shots + ' 枪。移动散布与射击散布相加得到总散布。');
        if (data.detailed) {
          const m = data.movement;
          note('★ 移动输入归零后首枪 ' + m.releases + ' 次，命中 ' + m.hits + ' 次，仍在移动 ' + m.rolling + ' 次。');
          note('速度取开枪帧的水平分量。一枪命中多个部位时显示首个有效命中。');
        } else note('本轮缺少完整的同帧速度和命中记录，仅展示散布。');
        if (data.rows.length < data.shots) note('仅展示前 1,024 枪。');
        const box = el('div', null, 'evidence-scroll');
        const table = el('table');
        const header = table.createTHead().insertRow();
        const labels = ['枪序', '时间 (s)', '间隔 (ms)', '移动散布 (°)', '射击散布 (°)', '总散布 (°)'];
        if (data.detailed) labels.push('速度 (m/s)', '结果');
        for (const label of labels) header.append(el('th', label));
        const bodyRows = table.createTBody();
        data.rows.forEach((r, i) => {
          const row = bodyRows.insertRow();
          const gap = i ? Math.round((r.tick - data.rows[i - 1].tick) * 1000 / 128) : '—';
          if (r.first) row.className = 'evidence-first';
          const values = [String(i + 1) + (r.first ? ' ★' : ''), (r.tick / 128).toFixed(3), gap,
            r.movement.toFixed(3), r.firing.toFixed(3), r.spread.toFixed(3)];
          if (data.detailed) values.push(r.speed > 0 && r.speed < .01 ? '<0.01' : r.speed.toFixed(2),
            r.hit ? ({ head: '头部', body: '躯干', legs: '腿部', sphere: '球靶' })[r.part] : '未命中');
          for (const v of values) row.insertCell().textContent = v;
        });
        box.append(table);
        body.append(box);
      } else {
        note('命中 ' + data.hits + ' / ' + data.shots + ' 枪' +
          (data.shots < 10 ? ' · 少于 10 枪，样本不足' : ''), data.shots < 10 ? 'evidence-warn' : '');
        const m = data.movement;
        if (!m) note('仅展示前 1,024 枪，整轮移动统计不可用。', 'evidence-warn');
        else {
          if (m.sampled < data.shots) note('同帧水平速度仅记录 ' + m.sampled + ' / ' + data.shots + ' 枪。', 'evidence-warn');
          if (m.releases) note('移动输入归零后首枪 ' + m.releases + ' 次，命中 ' + m.hits + ' 次，仍在移动 ' + m.rolling + ' 次。');
          else note('没有可核对的移动输入归零后首枪。');
        }
        note('★ 标记移动输入归零后、再次移动前的首枪。速度取开枪帧的水平分量。散布为总角度，无法单独判断急停质量。缺失数据用 — 表示。');
        const box = el('div', null, 'evidence-scroll');
        const table = el('table');
        const tr = table.createTHead().insertRow();
        for (const name of ['枪序', '时间 (s)', '速度 (m/s)', '散布 (°)', '结果', '目标']) tr.append(el('th', name));
        const tbody = table.createTBody();
        const targets = new Map();
        const part = { head: '头部', body: '身体', legs: '腿部', leg: '腿部' };
        data.rows.forEach((r, i) => {
          const row = tbody.insertRow();
          if (r.first) row.className = 'evidence-first';
          const target = r.hit && count(r.target) && count(r.born) ? r.target + '/' + r.born : null;
          if (target && !targets.has(target)) targets.set(target, targets.size + 1);
          for (const value of [String(i + 1) + (r.first ? ' ★' : ''),
            count(r.tick) && number(data.tickSeconds) && data.tickSeconds > 0 ? (r.tick * data.tickSeconds).toFixed(3) : '—',
            number(r.speed) ? (r.speed > 0 && r.speed < 0.01 ? '<0.01' : r.speed.toFixed(2)) : '—',
            number(r.spread) ? r.spread.toFixed(2) : '—',
            r.hit ? (Object.hasOwn(part, r.part) ? part[r.part] : '命中') : '未命中',
            target ? '#' + targets.get(target) : '—']) row.insertCell().textContent = value;
        });
        box.append(table);
        body.append(box);
        note('目标按本轮首次命中顺序编号，重生后重新编号。未命中的枪不推测目标。');
      }
    }
    dialog.addEventListener('close', () => { dialog.remove(); if (owner.isConnected) owner.focus(); }, { once: true });
    dialog.addEventListener('keydown', e => e.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  }

  let pending, cleanup;
  window.__aimRoundEvidence = {
    capture(record, counters, report, aided) {
      pending = null;
      cleanup?.();
      if (!window.__aimWatchedRound && !window.__aimPlaylist?.live) pending = summarize(record, counters, report, aided);
    },
    settle(record, source, eligible) {
      const data = pending;
      pending = null;
      if (!data || source !== 'workshop' || window.__aimWatchedRound || window.__aimPlaylist?.live || data.id !== record?.id ||
          data.shareCode !== record.shareCode || data.sceneHash !== record.sceneHash) return;
      data.eligible = eligible === true;
      let button, dialog, timer;
      const observer = new MutationObserver(refresh);
      const dispose = () => {
        observer.disconnect();
        clearTimeout(timer);
        if (dialog?.open) dialog.close();
        // The close event is queued until the next render, which can be
        // suspended in a hidden window. Remove the old round immediately.
        dialog?.remove();
        button?.remove();
        if (cleanup === dispose) cleanup = null;
      };
      function refresh() {
        if (cleanup !== dispose) return;
        if (button) {
          if (!button.isConnected) dispose();
          return;
        }
        const actions = document.querySelector('.al-result-overlay .al-run-actions');
        if (!actions) return;
        clearTimeout(timer);
        button = el('button', '本轮证据', 'coach-evidence');
        button.type = 'button';
        button.onclick = () => { if (!dialog?.open) dialog = show(data, button); };
        actions.append(button);
      }
      cleanup = dispose;
      observer.observe(document.body, { childList: true, subtree: true });
      timer = setTimeout(dispose, 5000);
      queueMicrotask(refresh);
    },
  };
})();
