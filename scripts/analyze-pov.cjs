'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createCase, summarize } = require('../app/aim-lab/pov-analysis.cjs');

const [file] = process.argv.slice(2);
if (!file) {
  console.error('用法：node scripts/analyze-pov.cjs <pov-annotations.json> [输出文件]');
  process.exitCode = 2;
} else {
  const input = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const result = createCase(input);
  const output = process.argv[3] ? path.resolve(process.argv[3]) : file.replace(/\.json$/i, '.validated.json');
  fs.writeFileSync(output, JSON.stringify(result, null, 2), 'utf8');
  console.log(JSON.stringify({ output, summary:summarize(result) }, null, 2));
}
