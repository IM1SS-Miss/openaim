'use strict';
const assert = require('node:assert/strict');

async function checkWorkshop({ js, find, until, click, capture, win, reload, pickText }) {
  const change = async (sel, value) => {
    await js('(() => {const input=' + find(sel) + ';input.value=' + JSON.stringify(value) +
      ';input.dispatchEvent(new Event("input",{bubbles:true}));input.dispatchEvent(new Event("change",{bubbles:true}));})()');
  };
  const shop = '#scene-library[open]';
  const tab = '.hall-tabs [data-action="tab-pw"]';
  const tile = shop + ' .scene-tile';
  const source = shop + ' [aria-label="来源"]';
  const order = shop + ' [aria-label="排序"]';
  const q = shop + ' input[type=search]';
  const close = () => click('.scene-close');
  const codes = () => js("Array.from(document.querySelectorAll('#scene-library .scene-tile'),x=>x.dataset.code)");
  try {
    await click(tab);
    await until(find(tile));
    await until(find('.scene-sync') + '?.disabled===false && ' + find('.scene-status') + '?.textContent.length>0', 'first sync', 65000);
    const snap = await js("window.__aimDesktop.sceneCatalog('read')");
    assert.ok(snap.items.length > 12 && snap.targets.length > 0, 'public source and target metadata have loaded');
    const balls = snap.items.filter(i => i.category === 'ball');
    const maps = snap.items.filter(i => i.category === 'map');
    console.log('SYNC', snap.items.length, 'players', maps.length, 'maps', balls.length, 'ball', snap.targets.length, 'basic');
    assert.ok(snap.items.some(i => i.rating > 0) && snap.items.some(i => i.playersWeek > 0));
    await capture('workshop-main');
    await change(source, 'public');
    for (const key of ['playersWeek','rating','plays']) {
      await change(order, key);
      const high = Math.max(...snap.items.map(item=>item[key] ?? -1));
      const byCode = new Map(snap.items.map(item=>[item.code,item]));
      const first = await codes();
      const metric = code => byCode.get(code)[key] ?? -1;
      assert.equal(metric(first[0]), high);
      await click('.catalog-pages button:last-child');
      const second = await codes();
      assert.equal(new Set([...first,...second]).size, 24);
      const values = [...first,...second].map(metric);
      assert.deepEqual(values, [...values].sort((a,b)=>b-a));
    }
    await change(order, 'rating');
    await capture('workshop-rating');
    await click('.scene-tabs [data-category=ball]');
    assert.ok((await js(find('.scene-count') + '.textContent')).includes(String(balls.length)));
    await capture('workshop-ball');
    const first = (await codes())[0];
    await change(q, 'NO.' + first.slice(0,6).toUpperCase());
    assert.ok((await codes()).includes(first));
    await click(tile);
    await until(find('.scene-detail .scene-external'));
    assert.equal(await js(find('.scene-detail .scene-external') + '.href'), 'https://ishoutu.cn/aim?pw=' + first);
    assert.equal(await js("!!document.querySelector('#scene-library .scene-detail .scene-go')"), false);
    await capture('workshop-detail');
    await click('.scene-detail .scene-analyze');
    await until(find('#coach-dialog-page .cd-analytics .cd-stats'));
    await click('.cd-preview-button');
    const preview = await js("JSON.parse(document.querySelector('.cd-preview pre').textContent)");
    assert.equal(preview.selectedProject.code, first);
    assert.equal(preview.selectedProject.playable, false);
    assert.equal(preview.selectedProject.playersWeek, snap.items.find(i => i.code === first).playersWeek);
    assert.ok(preview.projectCoverage.local > 100);
    await click('.cd-preview button');
    await capture('workshop-ai');
    await click('.coach-dialog-close');
    await until(find('.scene-detail .scene-external'));
    await click('.scene-detail > button');
    assert.equal(await js(find(q) + '.value'), 'NO.' + first.slice(0,6).toUpperCase());
    await close();
    await click('.ov-home [data-ov=scenes]');
    await until(find(tile));
    await change(source, 'public');
    assert.ok((await js(find('.scene-count') + '.textContent')).includes(String(snap.items.length)));
    await change(source, 'builtin');
    await change(q, '6973bd707a594514');
    await click(tile);
    await pickText('.scene-detail', '加入训练清单');
    await until(find('.scene-detail select'));
    await pickText('.scene-detail', '确认加入');
    await until(find('.scene-detail [role=status]') + "?.textContent.includes('已加入')");
    await capture('workshop-list');
    await close();
    await click('.hall-tabs [data-action=tab-ball]');
    await until(find('.tw-sync [data-act=browse-ball]') + "?.textContent.includes('" + balls.length + "')");
    await until(find('.tw-public-metrics') + "?.textContent.includes('★')");
    await change('.tw-sync select', 'rating');
    await capture('workshop-targets');
    await click('[data-act=browse-ball]');
    await until(find('.scene-tabs [data-category=ball][aria-pressed=true]'));
    await change(source, 'public');
    assert.ok((await js(find('.scene-count') + '.textContent')).includes(String(balls.length)));
    await change(source, 'target');
    assert.equal((await codes()).length, snap.targets.length);
    await click(tile);
    await until(find('.scene-detail .scene-go'));
    await click('.scene-detail .scene-analyze');
    await until(find('#coach-dialog-page .cd-analytics .cd-stats'));
    await click('.cd-preview-button');
    const selected = await js("JSON.parse(document.querySelector('.cd-preview pre').textContent)");
    assert.equal(selected.selectedProject.source, 'target');
    assert.ok(selected.selectedProject.playable);
    assert.ok(selected.projectCoverage.local > 100);
    await click('.cd-preview button');
    await click('.coach-dialog-close');
    await close();
    await click(tab);
    await until(find(tile));
    await click('.scene-original');
    await until(find('.hall-tabs [data-action=tab-pw].is-active'));
    await until(find('.pw'));
    await capture('workshop-original');
    await click('.ov-coach-tab');
    await until("window.__aimLobby.ready()");
    await reload();
    await click(tab);
    await until(find(tile));
    assert.equal((await js("window.__aimDesktop.sceneCatalog('read')")).syncedAt, snap.syncedAt);
    for (const [width,height] of [[1280,720],[1024,768],[480,800]]) {
      win.setContentSize(width,height);
      await until('innerWidth===' + width);
      assert.equal(await js(find(shop) + '.scrollWidth > ' + find(shop) + '.clientWidth + 1'), false);
      await capture('workshop-' + width);
    }
    await close();
    console.log('PASS workshop sync, sorting across pages, target workshop, details, local playlists, community and cache after reload');
  } catch (err) {
    console.error('Workshop state', await js("document.querySelector('#scene-library .scene-status')?.textContent"),
      await js("document.querySelector('#scene-library .scene-count')?.textContent"), await js("document.body.innerText.slice(-300)"));
    await capture('workshop-failure');
    throw err;
  }
}
module.exports = { checkWorkshop };
