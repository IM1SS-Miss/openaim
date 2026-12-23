'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aimLab', {
  profile: (action = 'summary', value) => ipcRenderer.invoke('lab:profile', action, value),
  clips: () => ipcRenderer.invoke('lab:clips'),
  replay: id => ipcRenderer.invoke('lab:replay', id),
  record: row => ipcRenderer.invoke('lab:record', row),
  onQuestion: fn => ipcRenderer.on('lab:question', (_, text) => fn(text)),
  ask: (text, category) => ipcRenderer.invoke('lab:ask', text, category)
});
