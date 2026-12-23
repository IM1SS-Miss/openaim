'use strict';
const { app } = require('electron');
const { openLab } = require('./window.cjs');

app.whenReady().then(() => openLab()).catch(error => {
  console.error(error);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
