// Preserve notification order while sharing one cross-thread delivery per task.
// Retain the nearest shooter per weapon and direction. Normalize simultaneous
// layers of one gun without merging a left/right crossfire into a single sound.
const side = pan => pan < -0.15 ? -1 : pan > 0.15 ? 1 : 0;
export function createAudioBatch(deliver, enqueue = queueMicrotask) {
 let pending = [], scheduled = false;
 const volleys = new Map();
 function flush() {
  if (!pending.length) return;
  const calls = pending;
  pending = [];
  volleys.clear();
  deliver({type:'audio-batch', calls});
 }
 return {
  push(call) {
   if (call.domain === 'audio' && call.method === 'playHurt' &&
       pending.some(c => c.domain === 'audio' && c.method === 'playHurt')) return;
   if (call.domain === 'audio' && call.method === 'clearEnemyShots') volleys.clear();
   if (call.domain === 'audio' && call.method === 'playEnemyFire') {
    const [distance, weapon, pan = 0] = call.args ?? [];
    if (!Number.isFinite(distance)) return;
    const key = weapon ?? 'vandal';
    if (!volleys.has(key)) volleys.set(key, []);
    const group = volleys.get(key);
    const same = group.find(c => side(c.args[2]) === side(pan));
    if (same) {
     if (distance < same.args[0]) same.args = [distance, weapon, pan, same.args[3]];
     return;
    }
    call = { ...call, args: [distance, weapon, pan] };
    group.push(call);
    const gain = 1 / Math.sqrt(group.length);
    for (const voice of group) voice.args[3] = gain;
   }
   pending.push(call);
   if (scheduled) return;
   scheduled = true;
   enqueue(() => {scheduled = false; flush()});
  },
  flush,
 };
}
