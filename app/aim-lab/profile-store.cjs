'use strict';
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { labRun, workshopRun, analyzeRun, trend } = require('./shot-analysis.cjs');
const { isDeepStrictEqual } = require('node:util');
const version = 1;
const requireValid = ok => { if (!ok) throw Error('档案版本、编号或记录不匹配。原档案未更改。'); };
function canonical(row) {
  if (row.source === 'lab') {
    requireValid(row.layout === 1);
    return { ...labRun({ ...row, done:true }), layout:1 };
  }
  requireValid(['native','web'].includes(row.source) && Array.isArray(row.shots));
  const detailed = row.shots.every(s => typeof s.hit === 'boolean');
  const native = row.source === 'native';
  requireValid(detailed || (native && row.shots.every(s => s.hit === null)));
  const rows = row.shots.map(s => {
    const ticks = s.time === null ? null : s.time / (native ? 1000/128 : 1);
    requireValid(ticks === null || (Number.isFinite(ticks) && ticks >= 0));
    return { ...s, tick:ticks === null ? null : Math.round(ticks) };
  });
  return workshopRun({ ...row, native, detailed, eligible:true, valid:true, tickSeconds:0.001, shots:row.samples, rows });
}
function create(file) {
  mkdirSync(path.dirname(file), { recursive:true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON');
  const current = db.prepare('PRAGMA user_version').get().user_version;
  if (current !== 0 && current !== version) { db.close(); throw Error('训练档案版本不兼容，请升级后读取。'); }
  if (!current) db.exec('BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL); CREATE INDEX IF NOT EXISTS recent ON rounds(at DESC); PRAGMA user_version=1; COMMIT');
  const insert = db.prepare('INSERT INTO rounds VALUES(?,?,?)');
  const find = db.prepare('SELECT * FROM rounds WHERE id=?');
  const ordered = ' FROM rounds ORDER BY at DESC,rowid DESC';
  const parse = r => ({ id:r.id, at:r.at, ...JSON.parse(r.data) });
  const all = () => db.prepare('SELECT *' + ordered).all().map(parse);
  function append(row,id=randomUUID(),at=Date.now()) {
    requireValid(typeof id === 'string' && /^[a-zA-Z0-9:_-]{1,160}$/.test(id) && Number.isSafeInteger(at) && at > 0 && at <= Date.now());
    const data = JSON.stringify(row);
    const prior = find.get(id);
    if (prior) { requireValid(prior.data === data); return false; }
    insert.run(id,at,data);
    return true;
  }
  const profile = () => {
    const result = db.prepare('SELECT COUNT(*) AS total, MIN(at) AS since, MAX(at) AS latest FROM rounds').get();
    const counts = db.prepare('SELECT COUNT(*) AS month, SUM(at>=?) AS week FROM rounds WHERE at>=?')
      .get(Date.now()-7*86400000, Date.now()-30*86400000);
    return { ...result, month:counts.month, week:counts.week || 0 };
  };
  return {
    record(raw) {
      const id = randomUUID();
      append({ ...labRun(raw), layout:1 },id);
      return {id};
    },
    archive(raw) {
      requireValid(typeof raw.id === 'string' && raw.id.length > 0);
      const row = workshopRun(raw);
      return append(row,row.source + ':' + raw.id);
    },
    profile,
    list(offset=0) {
      requireValid(Number.isSafeInteger(offset) && offset >= 0);
      return db.prepare('SELECT *' + ordered + ' LIMIT 30 OFFSET ?').all(offset).map(parse).map(({shots,...row}) => row);
    },
    advice() {
      return db.prepare("SELECT * FROM rounds WHERE json_extract(data,'$.source')='lab' ORDER BY at DESC,rowid DESC LIMIT 60").all().map(parse);
    },
    detail(id) {
      const raw = find.get(id);
      requireValid(raw);
      const row = parse(raw);
      const prior = row.source === 'lab' ? db.prepare(
        "SELECT * FROM rounds WHERE (at<? OR (at=? AND rowid<=(SELECT rowid FROM rounds WHERE id=?))) AND json_extract(data,'$.mode')=? AND json_extract(data,'$.width')=? AND json_extract(data,'$.retest')=? AND json_extract(data,'$.easy')=? AND json_extract(data,'$.layout')=? AND (?<>'track' OR json_extract(data,'$.samples')>=150) ORDER BY at DESC,rowid DESC LIMIT 6"
      ).all(row.at,row.at,id,row.mode,row.width,Number(row.retest),Number(row.easy),row.layout,row.mode).map(parse) : [];
      return { row, analysis:analyzeRun(row), trend:row.source === 'lab' ? trend(prior) : null };
    },
    remove(id) { db.prepare('DELETE FROM rounds WHERE id=?').run(id); },
    clear() { db.exec('DELETE FROM rounds'); },
    backup() { return JSON.stringify({ format:'openVaim-aim', version, rows:all() }); },
    restore(raw) {
      const b = JSON.parse(raw);
      requireValid(b?.format === 'openVaim-aim' && b.version === version && Array.isArray(b.rows));
      db.exec('BEGIN IMMEDIATE');
      let added = 0;
      try {
        const ids = new Set();
        for (const row of b.rows.reverse()) {
          requireValid(row && !ids.has(row.id));
          ids.add(row.id);
          const prior = find.get(row.id);
          const clean = canonical(row);
          const { at, id, ...body } = row;
          requireValid(isDeepStrictEqual(clean, body));
          if (prior) requireValid(row.at === prior.at);
          if (append(clean,row.id,row.at)) added++;
        }
        db.exec('COMMIT');
        return added;
      } catch (err) { db.exec('ROLLBACK'); throw err; }
    },
    close() { db.close(); },
  };
}
module.exports = { create };
