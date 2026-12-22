'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCoachAPI } = require('../app/api-config-manager.js');

function fixture(t, reply = () => Response.json({ choices: [{ message: { content: '已收到' } }] })) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-api-'));
  t.after(() => {
    for (const file of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, file));
    fs.rmdirSync(dir);
  });
  const calls = [];
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value, 'utf8'),
    decryptString: bytes => bytes.toString('utf8'),
  };
  const open = () => createCoachAPI(dir, storage, async (url, options) => {
    calls.push({ url, ...options, body: JSON.parse(options.body) });
    return reply(options, calls.length);
  });
  return { dir, storage, api: open(), open, calls };
}
const config = { provider: 'custom', endpoint: 'https://service.example/v1/', model: 'aim', apiKey: 'example-key', timeout: 5000, retries: 0 };

test('test the unsaved form using the real chat endpoint, save privately, then continue after restart', async t => {
  const { api, open, dir, calls } = fixture(t);
  assert.equal(api.read().configured, false);
  assert.equal(api.read().provider, 'deepseek');
  assert.equal(api.read().endpoint, 'https://api.deepseek.com');
  assert.equal(api.read().model, 'deepseek-flash');
  await api.test(config);
  assert.equal(api.read().configured, false);
  assert.equal(calls[0].url, 'https://service.example/v1/chat/completions');
  assert.equal(calls[0].headers.Authorization, 'Bearer example-key');
  assert.equal(calls[0].body.model, 'aim');
  assert.equal(calls[0].body.messages.length, 1);
  assert.ok(!JSON.stringify(calls[0].body).includes('example-key'));
  assert.equal(calls[0].redirect, 'error');
  const result = api.save(config);
  assert.equal(result.configured, true);
  assert.ok(!JSON.stringify(result).includes('example-key'));
  assert.ok(!fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8').includes('example-key'));
  const next = open();
  assert.deepEqual(result, next.read());
  const answer = await next.chat({ question: '如何练习？', context: { plans: ['网格射击'] }, history: [] });
  assert.equal(answer, '已收到');
  assert.equal(calls[1].headers.Authorization, 'Bearer example-key');
  assert.equal(calls[1].body.messages.at(-1).content, '如何练习？');
  assert.match(JSON.stringify(calls[1].body), /网格射击/);
  next.clear();
  assert.equal(open().read().configured, false);
});
test('OpenAI always uses the official URL, never forwards its key when switching provider or changing custom URL', async t => {
  const { api, calls } = fixture(t);
  api.save({ ...config, provider: 'openai', model: 'gpt-6-luna', endpoint: 'https://ignored.example' });
  await api.chat({ question: '测试' });
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(calls[0].body.model, 'gpt-6-luna');
  assert.equal(calls[0].body.messages[0].role, 'developer');
  assert.equal(calls[0].headers.Authorization, 'Bearer example-key');
  await api.test({ ...config, endpoint: 'http://127.0.0.1:11434', apiKey: '' });
  assert.equal(calls[1].url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(calls[1].headers.Authorization, undefined);
  api.save(config);
  await api.test({ ...config, endpoint: 'https://other.example/custom/v1/chat/completions/', apiKey: '' });
  assert.equal(calls[2].url, 'https://other.example/custom/v1/chat/completions');
  assert.equal(calls[2].headers.Authorization, undefined);
  for (const endpoint of ['http://external.example/v1','https://user:pass@example.com','https://example.com?key=1','file:///tmp/test']) {
    assert.throws(() => api.save({ ...config, endpoint }), /地址|HTTPS/);
  }
  assert.throws(() => api.save({ ...config, retries: 5 }), /重试/);
  assert.throws(() => api.save({ ...config, timeout: 0 }), /超时/);
  assert.throws(() => api.save({ ...config, model: ' ' }), /模型/);
  await assert.rejects(api.test({provider:'deepseek',model:'deepseek-flash',apiKey:''}), /API Key/);
});
test('HTTP errors hide API keys, no retries on authentication, unexpected response and cancellation', async t => {
  const denied = fixture(t, () => Response.json({error:{message:'bad example-key'}},{status:401}));
  await assert.rejects(denied.api.test({ ...config, retries: 3 }), e => /401/.test(e.message) && !e.message.includes(config.apiKey));
  assert.equal(denied.calls.length, 1);
  const empty = fixture(t, () => Response.json({choices: []}));
  await assert.rejects(empty.api.test(config), /空回答/);
  const busy = fixture(t, options => new Promise((resolve,reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), {once:true});
  }));
  const first = busy.api.test(config);
  await assert.rejects(busy.api.test(config), /上一条/);
  busy.api.cancel();
  await assert.rejects(first, /取消/);
});
test('a temporarily busy model can retry without duplicating conversation messages', async t => {
  const { api, calls } = fixture(t, (_, n) => n === 1 ? new Response('busy', { status: 503 }) :
    Response.json({choices:[{message:{content:'第二次成功'}}]}));
  api.save({ ...config, retries: 1 });
  assert.equal(await api.chat({question: '继续', history:[{role:'user', content:'前一句'},{role:'assistant',content:'回答'}]}), '第二次成功');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body, calls[1].body);
  assert.deepEqual(calls[1].body.messages.map(m=>m.role), ['system','user','assistant','user']);
});

test('DeepSeek pins the official host, defaults to Flash, and offers independent model and effort settings', async t => {
  const { api, open, calls } = fixture(t);
  const base = { ...api.read(), apiKey: 'test-only', endpoint: 'https://ignored.example' };
  const result = api.save(base);
  assert.equal(result.provider, 'deepseek');
  assert.equal(result.model, 'deepseek-flash');
  assert.equal(result.endpoint, 'https://api.deepseek.com');
  assert.equal(result.effort, 'high');
  const persisted = open();
  for (const effort of ['low','high','max']) {
    const model = effort === 'max' ? 'deepseek-v4-pro' : 'deepseek-flash';
    await persisted.test({ ...result, model, effort });
    const post = calls.at(-1);
    assert.equal(post.headers.Authorization, 'Bearer test-only');
    assert.equal(post.url, 'https://api.deepseek.com/v1/chat/completions');
    assert.equal(post.body.model, model);
    assert.equal(post.body.reasoning_effort, effort);
    assert.equal(post.body.messages.length, 1);
  }
  assert.throws(() => persisted.save({ ...result, model:'unknown'}), /模型/);
  assert.throws(() => persisted.save({ ...result, effort:'xhigh'}), /思考/);
  assert.throws(() => persisted.save({ ...result, provider:'openai' }), /API Key/);
  const local = persisted.save({ ...config, endpoint:'http://localhost:11434', apiKey:'' });
  assert.equal(local.hasKey,false);
  await persisted.chat({question:'test'});
  assert.equal(calls.at(-1).headers.Authorization,undefined);
  assert.equal(calls.at(-1).body.reasoning_effort,undefined);
});