'use strict';
const { BrowserWindow } = require('electron');
const path = require('node:path');
const advisor = require('./advice.cjs').createAdvisor();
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
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.ipc.handle('lab:ask', (_, text, category) => advisor.query(text, category));
  win.webContents.ipc.handle('lab:record', (_, row) => advisor.record(row));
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
module.exports = { openLab, assess, query: advisor.query };
