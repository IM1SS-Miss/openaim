export const modes = {
  switch: { label: '定点切换', hint: '看清新靶，再移到圆心单击。每靶只计第一枪。', radius: 23, query: '转火' },
  precision: { label: '小靶微调', hint: '对准小圆心再单击，试着减少临近目标的来回修正。', radius: 12, query: '微调' },
  track: { label: '横移跟枪', hint: '让准星跟住移动圆靶，无需点击。覆盖率按有效帧计算。', radius: 27, query: '跟枪' },
  stop: { label: '停步单点', hint: '每靶按 A 或 D，松开再点。只检查按键顺序，不模拟游戏精度恢复。', radius: 22, query: '急停' }
};
export const count = 16;
export const duration = 15000;
const grid = [[175,205],[563,306],[302,111],[648,181],[415,289],[150,134],[515,211],[244,317],
  [598,105],[331,193],[135,282],[442,139],[662,267],[250,160],[432,328],[560,190]];

export function createRound(mode, retest, easy) {
  const radius = modes[mode].radius * (easy ? 1.4 : 1);
  const keys = new Set();
  let hits = 0, samples = 0, early = 0, missing = 0, moved = false, elapsed = 0;
  const shots = [];
  let done = false;
  function target() {
    if (mode === 'track') {
      const phase = elapsed / (easy ? 3200 : 2200);
      const x = 110 + 580 * (1 - Math.abs(phase % 2 - 1));
      return { x: retest ? 800 - x : x, y: retest ? 240 : 210, radius };
    }
    const [x, y] = grid[samples % grid.length];
    return { x: retest ? 800 - x : x, y: retest ? 440 - y : y, radius };
  }
  function key(code, down) {
    if (code !== 'KeyA' && code !== 'KeyD') return;
    if (down) { keys.add(code); moved = true; }
    else keys.delete(code);
  }
  function click(pointer, time) {
    if (done || mode === 'track') return;
    elapsed = time;
    let input = 'ok';
    if (mode === 'stop') {
      if (keys.size) { early++; input = 'early'; }
      else if (!moved) { missing++; input = 'missing'; }
      moved = false;
    }
    const spot = target();
    const dx = pointer.x - spot.x, dy = pointer.y - spot.y;
    const hit = input === 'ok' && Math.hypot(dx, dy) <= radius;
    if (hit) hits++;
    shots.push({ time, dx, dy, input, hit });
    done = ++samples === count;
    return hit;
  }
  function frame(pointer, time) {
    if (done) return;
    elapsed = time;
    if (mode !== 'track') return;
    if (time >= duration) { done = true; return; }
    const spot = target();
    if (pointer && Math.hypot(pointer.x - spot.x, pointer.y - spot.y) <= radius) hits++;
    samples++;
  }
  function stats() {
    return { mode, retest, easy, hits, samples, early, missing, elapsed, done, shots,
      rate: samples ? hits / samples : null, moving: keys.size > 0, moved };
  }
  return { target, key, click, frame, stats };
}
