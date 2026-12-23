import { modes, createRound, count, duration } from './round.mjs';
import { openArchive } from './archive.mjs';
const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
ctx.scale(2, 2);
let mode = 'switch', round, start, pointer, animation, lookup = 0;
const add = (parent, tag, text) => {
  const child = document.createElement(tag);
  child.textContent = text;
  parent.append(child);
  return child;
};

async function search(text, category = '') {
  const request = ++lookup;
  $('query').value = text;
  $('category').value = category;
  const results = $('results');
  const { answer, matches, evidence, plan } = await window.aimLab.ask(text, category).catch(() =>
    ({ answer:'档案读取失败，请检查存储空间和版本。原档案已保留。', matches:[] }));
  if (request !== lookup) return;
  results.replaceChildren();
  if (evidence) add(results, 'p', evidence).className = 'evidence';
  if (plan) add(results,'button','采用建议并开始').onclick = () => {
    if (round) return;
    $('easy').checked = plan.easy;
    select(plan.mode, false);
    remaining = plan.rounds;
    begin(false);
  };
  if (!matches.length && !evidence) add(results, 'p', answer);
  for (const [i, card] of matches.entries()) {
    const article = add(results, 'article', '');
    add(article, 'h3', card.title);
    if (card.clip) {
      add(article,'p','画面观察 · ' + card.citation.title).className = 'clip-note';
      add(article,'p',card.clip.observation).className = 'clip-note';
      const play = add(article,'button','联网回看原片 ↗');
      play.onclick = async () => {
        try { await window.aimLab.replay(card.knowledgeId); }
        catch { play.textContent = '无法打开，请展开来源查看链接'; }
      };
      add(article,'p','练习建议');
    }
    add(article, 'p', i ? card.condition + '。' + card.correction + ' ' + card.verificationMetric + ' ' + card.boundary : answer);
    const more = add(article, 'details', '');
    add(more, 'summary', '可能原因与来源 · ' + card.knowledgeId);
    add(more, 'p', card.possibleCauses);
    const ref = card.citation;
    add(article, 'footer', ref.kind);
    add(article, 'p', '资料置信度 · ' + card.confidence.label + '。' + card.confidence.reason);
    add(more, 'p', ref.author + ' · ' + ref.title + ' · ' + ref.section + '。' + ref.basis);
    add(more, 'p', ref.url);
    if (card.recommendedDrill && modes[card.recommendedDrill]) {
      add(article, 'button', '选择' + modes[card.recommendedDrill].label + ' ↗').onclick =
        () => select(card.recommendedDrill, false);
    }
  }
}
document.querySelector('form').onsubmit = e => {
  e.preventDefault();
  search($('query').value, $('category').value);
};
for (const b of $('examples').children) b.onclick = () => search(b.textContent);
$('personal').onclick = () => search('根据我的成绩今天练什么');
window.aimLab.clips().then(items => {
  $('clips').options[0].textContent = '视频案例 · ' + items.length + ' 个动作';
  for (const [key, label] of [['aim','枪法'],['position','身位']]) {
    const group = add($('clips'),'optgroup');
    group.label = label;
    for (const item of items.filter(c => c.category === key)) {
      const opt = add(group,'option',item.title + ' · ' + item.video.split(' · ')[0]);
      opt.value = item.title;
    }
  }
});
$('clips').onchange = () => {
  if ($('clips').value) search($('clips').value);
  $('clips').selectedIndex = 0;
};
window.aimLab.onQuestion(text => { if (!round) search(text); });
let remaining = null;
$('profile').onclick = () => openArchive();
$('archive').onclose = () => {
  search(modes[mode].query);
};
window.addEventListener('archive-change', () => {
  $('history').textContent = '在训练档案中查看历史成绩。';
  select(mode);
});

function paint(target) {
  const { x, y, radius } = target;
  ctx.fillStyle = '#101f29';
  ctx.fillRect(0, 0, 800, 440);
  ctx.strokeStyle = '#1c303c';
  ctx.beginPath();
  for (let i = 0; i <= 800; i += 40) { ctx.moveTo(i,0); ctx.lineTo(i,440); }
  for (let i = 0; i <= 440; i += 40) { ctx.moveTo(0,i); ctx.lineTo(800,i); }
  ctx.stroke();
  function disc(cx, cy, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!round) {
    for (const [cx,cy] of [[140,290],[255,120],[560,305],[670,148]]) {
      disc(cx,cy,16,'#28404b');
      disc(cx,cy,13,'#152631');
    }
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#a2b4c1';
    ctx.fillText(mode === 'track' ? '15 秒  /  持续跟随' : '16 靶  /  单次点击',400,320);
  }
  disc(x,y,radius,'#ff7568');
  disc(x,y,radius * .62,'#ec5149');
  disc(x,y,3,'#fff1d8');
}
function select(id, query = true) {
  if (round) return;
  remaining = null;
  $('start').textContent = '开始练习';
  mode = id;
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === id);
  $('title').textContent = modes[id].label;
  $('hint').textContent = modes[id].hint;
  $('score').textContent = '准备就绪';
  paint({ x:400, y:214, radius:modes[id].radius * ($('easy').checked ? 1.4 : 1) });
  if (query) search(modes[id].query);
}
for (const [id, m] of Object.entries(modes)) {
  const b = add($('modes'), 'button', m.label);
  b.dataset.mode = id;
  b.onclick = () => select(id);
}
function lock(active) {
  $('profile').disabled = $('history').inert = active;
  $('cancel').hidden = !active;
  $('start').hidden = $('retest').hidden = active;
  $('easy').disabled = active;
  $('modes').inert = document.querySelector('aside').inert = active;
  document.querySelector('aside').hidden = active && round.stats().retest;
}
function finish(aborted) {
  if (!round) return;
  cancelAnimationFrame(animation);
  const s = round.stats();
  const next = remaining;
  round = null;
  lock(false);
  select(mode, false);
  if (aborted || s.rate === null) {
    $('hint').textContent = '本轮已中止，未计入记录。';
    return;
  }
  const result = (s.rate * 100).toFixed(1) + '%　' + s.hits + '/' + s.samples +
    (mode === 'track' ? ' 帧覆盖' : mode === 'stop' ? ' 合规命中' : ' 命中') +
    '　' + (s.elapsed / 1000).toFixed(2) + ' 秒';
  $('score').textContent = result;
  $('hint').textContent = mode === 'stop' ? '未松键 ' + s.early + ' 次，未移动 ' + s.missing + ' 次。' :
    '本轮完成。比较时请保持相同窗口、难度和题型。';
  const history = $('history');
  if (!history.children.length) history.replaceChildren();
  const row = document.createElement('div');
  row.textContent = modes[mode].label + (s.retest ? ' · 复测' : ' · 练习') +
    (s.easy ? ' · 简易　' : ' · 标准　') + result;
  history.prepend(row);
  if (next !== null && !s.retest) {
    remaining = next - 1;
    $('start').textContent = remaining ? '继续练习' : '开始计划复测';
    $('hint').textContent += remaining ? ' 计划还剩 1 轮练习和 1 轮复测。' : ' 下一轮是独立复测。';
  }
  const prior = lookup;
  window.aimLab.record({ ...s, width: canvas.clientWidth }).then(profile => {
    const review = add(row, 'button', s.mode === 'track' ? '查看覆盖率' : '逐枪复盘');
    review.onclick = () => openArchive(profile.id);
    if (!round && prior === lookup) search(modes[s.mode].query);
  }).catch(() => { add(row,'span','　保存失败，本轮未归档。'); });
}
function tick() {
  const ms = performance.now() - start;
  round.frame(pointer, ms);
  const s = round.stats();
  if (s.done) return finish(false);
  paint(round.target());
  $('score').textContent = mode === 'track' ? ((duration - ms) / 1000).toFixed(1) + ' 秒' :
    s.samples + ' / ' + count + '　' + (ms / 1000).toFixed(1) + ' 秒';
  if (mode === 'stop' && !s.retest) {
    $('hint').textContent = s.moving ? '松开移动键后再点击' : s.moved ? '已松键，请单击' : modes.stop.hint;
  }
  animation = requestAnimationFrame(tick);
}
function begin(retest) {
  if (round) return;
  round = createRound(mode, retest, $('easy').checked);
  lock(true);
  $('title').textContent += retest ? ' · 复测' : ' · 练习';
  $('hint').textContent = retest ? '复测中，动作提示已隐藏。' : modes[mode].hint;
  pointer = null;
  start = performance.now();
  tick();
}
function point(e) {
  const box = canvas.getBoundingClientRect();
  return { x:(e.clientX - box.left) * 800 / box.width, y:(e.clientY - box.top) * 440 / box.height };
}
canvas.onpointermove = e => { pointer = point(e); };
canvas.onpointerleave = () => { pointer = null; };
canvas.onpointerdown = e => {
  if (!round || e.button !== 0 || mode === 'track') return;
  const hit = round.click(point(e), performance.now() - start);
  const s = round.stats();
  if (s.done) return finish(false);
  if (!s.retest && mode !== 'stop') $('hint').textContent = hit ? '命中' : '脱靶，下一靶确认落点再点击。';
  paint(round.target());
};
window.onkeydown = e => {
  if (e.code === 'Escape') finish(true);
  else if (!e.repeat) round?.key(e.code, true);
};
window.onkeyup = e => round?.key(e.code, false);
window.onblur = () => finish(true);
window.onresize = () => finish(true);
$('start').onclick = () => begin(remaining === 0);
$('retest').onclick = () => begin(true);
$('cancel').onclick = () => finish(true);
$('easy').onchange = () => select(mode, false);
select(mode);
