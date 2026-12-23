'use strict';
const { BrowserWindow, app, dialog, shell } = require('electron');
const { clips, replay } = require('../cn-knowledge.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
let archive, root;
function useArchiveRoot(dir) { root = dir; }
function store() {
  if (!archive) archive = require('./profile-store.cjs').create(path.join(root || app.getPath('userData'), 'aim-profile-v1.sqlite'));
  return archive;
}
const advisor = require('./advice.cjs').createAdvisor(() => store().advice());
app.once('will-quit', () => archive?.close());

async function manage(win, action, value) {
  const db = store();
  if (!action || action === 'summary') return db.profile();
  if (action === 'list') return db.list(value);
  if (action === 'detail') return db.detail(value);
  if (action === 'export') {
    const file = await dialog.showSaveDialog(win, { defaultPath:'openVaim-aim-' + Date.now() + '.json' });
    if (file.canceled) return;
    await fs.writeFile(file.filePath, db.backup(), { flag:'wx' });
    return '已导出到新文件。';
  }
  if (action === 'import') {
    const pick = await dialog.showOpenDialog(win, { properties:['openFile'], filters:[{name:'专项备份', extensions:['json']}] });
    if (pick.canceled) return;
    const raw = await fs.readFile(pick.filePaths[0], 'utf8');
    return '已合并 ' + db.restore(raw) + ' 轮，重复编号未新增。';
  }
  if (action !== 'clear' && action !== 'remove') throw Error('未知档案操作');
  const result = await dialog.showMessageBox(win, { type:'warning', buttons:['取消','永久删除'], defaultId:0, cancelId:0,
    message:action === 'clear' ? '删除全部专项和手动归档的回合？原教练记录与外部备份保留。' : '永久删除这一轮及其逐枪数据？' });
  if (result.response !== 1) return;
  if (action === 'clear') db.clear(); else db.remove(value);
  return '已删除。';
}
let lab;

async function openLab(parent, show = true, question = '') {
  if (lab && !lab.isDestroyed()) {
    if (lab.isMinimized()) lab.restore();
    lab.focus();
    if (question) lab.webContents.send('lab:question', question);
    return;
  }
  const win = lab = new BrowserWindow({
    parent, title: 'openVaim · 枪法专项', width: 1240, height: 820,
    minWidth: 900, minHeight: 660, show: false, autoHideMenuBar: true,
    backgroundColor: '#10181e',
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'), partition: 'aim-practice'
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.ipc.handle('lab:clips', () => clips());
  win.webContents.ipc.handle('lab:replay', (event, id) => {
    const url = replay(id);
    if (!url || event.senderFrame !== win.webContents.mainFrame) throw Error('视频片段不可用');
    return shell.openExternal(url);
  });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.ipc.handle('lab:ask', (_, text, category) => advisor.query(text, category));
  win.webContents.ipc.handle('lab:record', (_, row) => store().record(row));
  win.webContents.ipc.handle('lab:profile', (_, action, value) => manage(win, action, value));
  win.on('closed', () => { if (win === lab) advisor.clear(); });
  try {
    await win.loadFile(path.join(__dirname, 'index.html'));
    if (question && !win.isDestroyed()) win.webContents.send('lab:question', question);
    if (show && !win.isDestroyed()) win.show();
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}
function assess(view, reset) {
  advisor.assess(view, reset);
  if (reset && lab && !lab.isDestroyed()) lab.destroy();
}
module.exports = { openLab, useArchiveRoot, assess, query: advisor.query, archive: data => store().archive(data) };
