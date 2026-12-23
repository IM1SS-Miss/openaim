'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');

async function checkAnalysis({ js, find, until, click, capture, stored, win, reload, readyHome }) {
  const raw = await stored();
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const json = JSON.parse(body);
    requests.push({ url: req.url, auth: req.headers.authorization, ...json });
    if (json.messages.at(-1).content === '停止测试') await delay(800);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: '已分析训练记录 · ' + requests.length + ' <i>保持原文</i>' } }] }));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/v1';
  const fill = (sel, value) => js('(()=>{const field=' + find(sel) + ';field.value=' + JSON.stringify(value) +
    ';field.dispatchEvent(new Event("input",{bubbles:true}));field.dispatchEvent(new Event("change",{bubbles:true}));})()');
  const close = sel => js(find(sel) + '.close()');
  const chat = '#coach-dialog-page';
  const input = '#dialog-chat-input';
  const display = async sel => {
    await until(find(sel) + '?.getClientRects().length', sel);
    assert.ok(await js("(() => { const el = " + find(sel) + ";const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) })()"), sel + ' is unobstructed');
  };
  try {
    await js("localStorage.setItem('es-playlists-v1', JSON.stringify([{id:'local-test-list', name:'测评复习', items:[{code:'6973bd707a594514',rounds:2}]}]))");
    await click('.ov-home [data-ov=analysis]');
    await until(find(chat + '[open] .cd-session'));
    await display(input);
    await until(find('.cd-status') + "?.dataset.ready==='no'");
    await capture('ai-initial');
    await fill(input,'闪后出角要看什么');
    await click('.cd-local');
    await until(find('.cd-assistant .cd-message-text') + "?.textContent.includes('CURVEBALL')");
    assert.ok(await js(find('.cd-assistant .cd-message-text') + ".textContent.includes('官方演示画面')"));
    assert.equal(requests.length,0);
    await click('.cd-clear');
    await fill(input, '只在离线检查我的定位和本周训练数据');
    await click('.cd-local');
    await until(find('.cd-assistant .cd-message-text') + "?.textContent.includes('中位数')");
    assert.equal(requests.length, 0);
    assert.ok(await js(find('.cd-assistant .cd-message-text') + ".textContent.includes('本周')"));
    assert.ok(await js(find('.cd-assistant .cd-message-text') + ".textContent.includes('个人判断')"));
    await click('.cd-clear');
    await click('.cd-config');
    await until(find('#coach-api-dialog .ca-settings fieldset') + '?.disabled===false');
    assert.equal(await js(find('#dialog-api-provider') + '.value'), 'deepseek');
    assert.equal(await js(find('#dialog-deepseek-model') + '.value'), 'deepseek-flash');
    assert.equal(await js(find('#dialog-api-effort') + '.value'), 'high');
    await fill('#dialog-deepseek-model', 'deepseek-v4-pro');
    await fill('#dialog-api-effort', 'max');
    await fill('#dialog-api-provider', 'openai');
    assert.equal(await js(find('#dialog-custom-endpoint') + '.value'), 'https://api.openai.com/v1');
    await fill('#dialog-api-provider', 'deepseek');
    assert.equal(await js(find('#dialog-deepseek-model') + '.value'), 'deepseek-v4-pro');
    assert.equal(await js(find('#dialog-api-effort') + '.value'), 'max');
    await fill('#dialog-deepseek-model', 'deepseek-flash');
    await fill('#dialog-api-effort', 'high');
    await capture('deepseek-settings');
    await display('#dialog-api-key');
    await fill('#dialog-api-provider', 'custom');
    await fill('#dialog-custom-endpoint', url);
    await fill('#dialog-api-model', 'example-local');
    await fill('#dialog-api-key', 'dummy-test-only');
    await capture('ai-config');
    await click('#coach-api-dialog .api-test-btn');
    await until(find('#coach-api-dialog .ca-feedback') + "?.dataset.kind==='success'", 'API test succeeds');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].messages.length, 1);
    assert.equal(requests[0].url, '/v1/chat/completions');
    assert.equal(requests[0].auth, 'Bearer dummy-test-only');
    assert.equal((await js("window.__aimDesktop.coachAI('read')")).configured, false);
    await click('#coach-api-dialog .ca-accent');
    await until(find('.cd-status') + "?.dataset.ready==='yes'");
    assert.equal(await js("localStorage.getItem('coaching-api-config-v1')"), null);
    assert.ok(!JSON.stringify(await js("window.__aimDesktop.coachAI('read')")).includes('dummy-test-only'));
    await click('.cd-preview-button');
    await until(find('.cd-preview pre'));
    const summary = await js('JSON.parse(document.querySelector(".cd-preview pre").textContent)');
    assert.equal(summary.playlists[0].name, '测评复习');
    assert.ok(summary.projectCoverage.local > 100, 'local drill library included');
    assert.ok(summary.abilities.some(a => a.valid === 3));
    assert.ok(summary.aimReference.evidence.includes('中位数'));
    assert.ok(summary.aimReference.cards[0].source);
    assert.ok(summary.recent.length >= 8);
    await capture('ai-preview');
    await close('.cd-preview');
    await fill(input, '分析我的训练清单');
    await js(find(input) + ".dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',ctrlKey:true,isComposing:true}))");
    await delay(120);
    assert.equal(requests.length, 1);
    await click('#dialog-chat-send');
    await until(find('.cd-assistant .cd-message-text') + "?.textContent.includes('已分析')");
    assert.equal(requests[1].model, 'example-local');
    assert.ok(requests[1].messages.some(m => m.content.includes('测评复习')));
    assert.ok(requests[1].messages.some(m => m.content.includes('aimReference')));
    assert.ok(!JSON.stringify(requests[1]).includes('只在离线检查'));
    assert.equal(await js("document.querySelector('.cd-assistant .cd-message-text i')"), null);
    await capture('ai-answer');
    await fill(input, '继续分析');
    await js(find(input) + ".dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',ctrlKey:true}))");
    await until("document.querySelectorAll('.cd-assistant .cd-message-text:not(.cd-pending)').length===2");
    assert.equal(requests[2].messages.at(-2).role, 'assistant');
    assert.ok(requests[2].messages.at(-2).content.includes('已分析'));
    await click('.cd-clear');
    await click('.cd-attach input');
    await fill(input, '不带训练摘要');
    await click('#dialog-chat-send');
    await until(find('.cd-assistant .cd-message-text') + "?.textContent.includes('已分析')");
    assert.deepEqual(requests[3].messages.map(m => m.role), ['system', 'user']);
    await fill(input, '停止测试');
    await click('#dialog-chat-send');
    await click('.cd-stop');
    await until("!document.querySelector('.cd-pending')");
    await click('.coach-dialog-close');
    await until("!document.getElementById('coach-dialog-page')");
    await click('.hall-tabs .ov-analysis-tab');
    await until(find(chat + '[open] .cd-session'));
    await click('.coach-dialog-close');
    await readyHome('plan');
    await click('.ov-home .ov-ghost');
    await js("localStorage.setItem('coaching-api-config-v1',JSON.stringify({secret:'legacy-test-only'}))");
    await click('[data-coach-page=data]');
    await until(find('#aim-coach .ca-settings fieldset') + '?.disabled===false');
    assert.equal(await js(find('#api-model') + '.value'), 'example-local');
    assert.equal(await js(find('#api-key') + '.value'), '');
    await click('#aim-coach .ca-accent');
    await until("!localStorage.getItem('coaching-api-config-v1')");
    assert.equal((await js("window.__aimDesktop.coachAI('read')")).hasKey, true);
    await capture('ai-data');
    for (const page of ['data','report','match','training']) {
      await click('[data-coach-page=' + page + ']');
      await click('.coach-dialog-btn');
      await until(find(chat + '[open] .cd-session'));
      await display(input);
      assert.equal(await js("document.querySelectorAll('#coach-dialog-page').length"), 1);
      if (page === 'report') {
        for (const [width, height] of [[1280,720],[480,800],[1440,900]]) {
          win.setContentSize(width, height);
          await until('innerWidth === ' + width);
          await capture('ai-analysis-' + width);
          assert.equal(await js("document.querySelector('.cd-layout').scrollWidth>document.querySelector('.cd-layout').clientWidth + 1"), false);
        }
      }
      await click('.coach-dialog-close');
      assert.equal(await js(find('#aim-coach') + '.dataset.page'), page);
    }
    await click('[data-coach-page=data]');
    await click('#aim-coach .ca-clear');
    await click('#aim-coach .ca-confirm .ca-clear');
    await until(find('#aim-coach .ca-indicator') + "?.dataset.state===''");
    assert.equal((await js("window.__aimDesktop.coachAI('read')")).configured, false);
    await click('.coach-close');
    assert.equal(raw, await stored(), 'AI never writes coach data');
    console.log('PASS AI forms, real HTTP loopback, context, follow-up, cancellation, Chinese IME, four coach tabs, clear and privacy');
  } catch(err) {
    console.error('AI check failed', await js("document.querySelector('.ca-feedback')?.textContent"), await js("document.querySelector('#analytics-content')?.textContent?.slice(0,150)"));
    await capture('ai-failure');
    throw err;
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
module.exports = { checkAnalysis };
