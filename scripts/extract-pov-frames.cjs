'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const [input, start='0', end='10', fps='2', output='pov-frames'] = process.argv.slice(2);
if (!input) {
  console.error('用法：node scripts/extract-pov-frames.cjs <video> [开始秒] [结束秒] [fps] [输出目录]');
  process.exitCode = 2;
} else {
  const startSec = Number(start), endSec = Number(end), rate = Number(fps);
  if (![startSec,endSec,rate].every(Number.isFinite) || startSec < 0 || endSec <= startSec || rate <= 0 || rate > 10) {
    throw Error('时间范围或 fps 无效');
  }
  const out = path.resolve(output);
  fs.mkdirSync(out, { recursive:true });
  const result = spawnSync('ffmpeg', [
    '-hide_banner','-loglevel','error','-ss',String(startSec),'-to',String(endSec),
    '-i',path.resolve(input),'-vf',`fps=${rate}`,'-frame_pts','1',
    path.join(out,'frame-%06d.png'),
  ], { stdio:'inherit', windowsHide:true });
  if (result.status !== 0) process.exitCode = result.status ?? 1;
  else console.log(JSON.stringify({ output:out, startSec, endSec, fps:rate }));
}
