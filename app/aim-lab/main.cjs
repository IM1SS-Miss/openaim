'use strict';
const { app } = require('electron');
const path = require('node:path');
// Only share the archive, never the desktop's Chromium profile.
const { openLab, useArchiveRoot } = require('./window.cjs');
useArchiveRoot(app.isPackaged ? path.join(app.getPath('appData'), 'AimTrainer') :
  path.resolve(__dirname, '../../test-data/AimTrainer'));

app.whenReady().then(() => openLab()).catch(error => {
  console.error(error);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
