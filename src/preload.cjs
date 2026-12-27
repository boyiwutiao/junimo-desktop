'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  config: () => ipcRenderer.invoke('pet:config'),
  ready: () => ipcRenderer.send('pet:ready'),
  shape: rects => ipcRenderer.send('pet:shape', rects),
  failed: reason => ipcRenderer.send('pet:failed', String(reason)),
  action: callback => { ipcRenderer.on('pet:action', (_, message) => callback(message)); },
  over: value => ipcRenderer.send('pet:over', !!value),
  idle: value => ipcRenderer.send('pet:idle', !!value),
  run: action => ipcRenderer.send('pet:run',action),
  tint: key => ipcRenderer.send('pet:tint', key),
  menu: () => ipcRenderer.send('pet:menu'),
  panel: page => ipcRenderer.send('pet:panel',page),
  drag: (phase,offset) => ipcRenderer.send('pet:drag', phase,offset),
});
