'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aimLab', {
  record: row => ipcRenderer.invoke('lab:record', row),
  onQuestion: fn => ipcRenderer.on('lab:question', (_, text) => fn(text)),
  ask: (text, category) => ipcRenderer.invoke('lab:ask', text, category)
});
