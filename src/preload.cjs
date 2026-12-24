'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  config: () => ipcRenderer.invoke('pet:config'),
  ready: () => ipcRenderer.send('pet:ready'),
  failed: reason => ipcRenderer.send('pet:failed', String(reason)),
  action: callback => { ipcRenderer.on('pet:action', (_, message) => callback(message)); },
  over: value => ipcRenderer.send('pet:over', !!value),
  tint: key => ipcRenderer.send('pet:tint', key),
  menu: () => ipcRenderer.send('pet:menu'),
  drag: phase => ipcRenderer.send('pet:drag', phase),
});
