import { modes } from './round.mjs';
const $ = id => document.getElementById(id);
const call = window.aimLab.profile;
const fmt = (n,p=1) => Number.isFinite(n) ? n.toFixed(p).replace(/^-0(?=\.0+$|$)/,'0') : '—';
const stamp = at => new Date(at).toLocaleString('zh-CN',{hour12:false});
const label = r => r.source === 'lab' ? modes[r.mode].label + (r.easy ? ' · 简易' : ' · 标准') +
  (r.retest ? '复测' : '练习') : (r.source === 'web' ? 'Web' : '原生') + ' · 工坊';
const add = (parent, tag, text='') => {
  const e = document.createElement(tag);
  e.textContent = text;
  parent.append(e);
  return e;
};
let offset = 0, selection = 0;
function plot(parent,a) {
  const canvas = add(parent,'canvas');
  canvas.width = canvas.height = 360;
  canvas.setAttribute('aria-label','叠加落点。绿色命中，红色脱靶，黄色输入错误。');
  const ctx = canvas.getContext('2d');
  ctx.translate(180,180);
  const scale = 160 / Math.max(a.radius*2,...a.shots.map(s => Math.hypot(s.dx,s.dy)));
  ctx.strokeStyle = '#395460';
  ctx.beginPath(); ctx.moveTo(-180,0); ctx.lineTo(180,0); ctx.moveTo(0,-180); ctx.lineTo(0,180); ctx.stroke();
  ctx.strokeStyle = '#d3e3ec'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0,0,scale*a.radius,0,2*Math.PI); ctx.stroke();
  a.shots.forEach(s => {
    ctx.fillStyle = s.input !== 'ok' ? '#fdd579' : s.hit ? '#70f4ce' : '#ff7568';
    ctx.beginPath(); ctx.arc(s.dx*scale,s.dy*scale,6,0,2*Math.PI); ctx.fill();
  });
}
function render({ row:r, analysis:a, trend:t }) {
  const box = $('detail');
  box.replaceChildren();
  const head = add(box,'div'); head.className = 'strip';
  add(head,'h3',label(r) + '　' + r.hits + '/' + r.samples + (r.mode==='track'?' 帧覆盖':' 命中'));
  add(head,'button','删除本轮').onclick = () => manage('remove',r.id);
  add(box,'p',stamp(r.at) + (t ? '　画布宽 ' + r.width + '　' + fmt(r.seconds,2) + ' 秒' : '　场景 ' + r.shareCode + ' / ' + r.sceneHash));
  if (t) add(box,'p',t.before ? '同条件中位数 · 前三轮 → 最近三轮　' + fmt(t.before.rate) + '% → ' + fmt(t.after.rate) +
    '%　' + fmt(t.before.seconds,2) + ' 秒 → ' + fmt(t.after.seconds,2) + ' 秒' :
    '截至本轮有 ' + t.n + '/6 轮可比成绩，满 6 轮后比较两个三轮组。');
  if (!a) {
    add(box,'h2','有效帧覆盖率　' + fmt(100*r.hits/r.samples) + '%');
    add(box,'p','跟枪按渲染帧计分，没有点击记录。少于 150 帧的轮次不计入趋势。');
    return;
  }
  const lab = r.source === 'lab';
  if (lab) {
    const review = add(box,'div'); review.className='review';
    plot(review,a);
    const notes = add(review,'div');
    add(notes,'h3','靶心距离中位数 ' + fmt(a.medianError) + '　P90 ' + fmt(a.p90));
    add(notes,'p','16 个落点叠加 · 靶半径 ' + fmt(a.radius) + '。横轴向右、纵轴向下为正，单位按 800 × 440 画布计算。');
    add(notes,'p','绿点命中，红点脱靶，黄点输入错误。合规脱靶 ' + a.misses + ' 枪，' +
      Object.entries(a.directions).map(([d,n]) => d+n).join('、') + '。');
    if (r.mode === 'stop') add(notes,'p','落在靶内 ' + a.onTarget + ' 次，未松键 ' + r.early + ' 次，漏按 ' + r.missing + ' 次。');
  } else {
    add(box,'p','速度可用 ' + a.measured + '/' + r.samples + ' 枪，其中速度大于零 ' + a.moving + ' 枪。' +
      (a.first ? '松键后首枪命中 ' + a.firstHits + '/' + a.first + '。' : '没有可核对的松键后首枪。'));
  }
  add(box,'p','枪间隔中位数 ' + fmt(a.typicalGap,0) + ' ms。时间从本轮开始计，缺失项显示 —。');
  const wrap = add(box,'div'); wrap.className = 'table';
  const table = add(wrap,'table'), tr = table.createTHead().insertRow();
  const fields = lab ? ['横偏','纵偏','距靶心'] : ['速度 m/s','散布 °','松键首枪'];
  for (const h of ['枪序','时间 ms','间隔 ms',...fields,'结果']) add(tr,'th',h);
  const body = table.createTBody();
  a.shots.forEach((s,i) => {
    const row = body.insertRow();
    const result = s.input === 'early' ? '未松键' : s.input === 'missing' ? '漏按' : s.hit === null ? '—' : s.hit ? '命中' : '脱靶';
    if (s.hit === false) row.className = 'miss';
    const metrics = lab ? [fmt(s.dx),fmt(s.dy),fmt(Math.hypot(s.dx,s.dy))] : [fmt(s.speed,2),fmt(s.spread,3),s.first===null?'—':s.first?'是':'否'];
    for (const value of [i+1,fmt(s.time,0),fmt(s.gap,0),...metrics,result]) row.insertCell().textContent = value;
  });
}
function failure(err) { $('notice').textContent = '操作失败，请检查文件和存储空间。' + err.message.split('Error: ').at(-1); }
async function show(id) {
  const serial = ++selection;
  for (const btn of $('records').children) btn.setAttribute('aria-pressed', btn.dataset.id===id);
  try {
    const detail = await call('detail',id);
    if (serial === selection) render(detail);
  } catch (err) { failure(err); }
}
async function refresh(id) {
  try {
    const { total, week, month } = await call('summary');
    if (offset >= total) offset = 0;
    const rows = await call('list',offset);
    $('totals').textContent = '近 7 天 ' + week + ' 轮　近 30 天 ' + month + ' 轮　共 ' + total + ' 轮';
    $('records').replaceChildren(); $('detail').replaceChildren();
    $('prev').disabled = !offset;
    $('next').disabled = offset + rows.length >= total;
    for (const row of rows) {
      const b = add($('records'),'button',label(row) + '\n' + stamp(row.at) + ' · ' + fmt(100*row.hits/row.samples) + '%');
      b.dataset.id = row.id;
      b.onclick = () => show(row.id);
    }
    if (rows.length) await show(id || rows[0].id);
    else add($('detail'),'p','完成一轮专项练习，或在工坊的本轮证据中手动归档。');
  } catch (err) { failure(err); }
}
async function manage(action,id) {
  try {
    const message = await call(action,id);
    if (!message) return;
    $('notice').textContent = message;
    if (action !== 'export') {
      window.dispatchEvent(new Event('archive-change'));
      offset = 0;
      await refresh();
    }
  } catch (err) { failure(err); }
}
$('manage').onclick = e => { if (e.target.dataset.action) manage(e.target.dataset.action); };
$('back').onclick = () => $('archive').close();
$('next').onclick = () => { offset += 30; refresh(); };
$('prev').onclick = () => { offset = Math.max(0,offset-30); refresh(); };
export function openArchive(id) {
  offset = 0;
  $('archive').showModal();
  refresh(id);
}
