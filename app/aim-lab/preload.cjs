'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aimLab', {
  ask: (text, category) => ipcRenderer.invoke('lab:ask', text, category)
});
