'use strict';
const { BrowserWindow } = require('electron');
const path = require('node:path');
const { ask } = require('../cn-knowledge.cjs');
let lab;

async function openLab(parent, show = true) {
  if (lab && !lab.isDestroyed()) {
    if (lab.isMinimized()) lab.restore();
    lab.focus();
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
  win.webContents.ipc.handle('lab:ask', (_, text, category) => ask(text, { category }));
  try {
    await win.loadFile(path.join(__dirname, 'index.html'));
    if (show && !win.isDestroyed()) win.show();
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}
module.exports = { openLab };
