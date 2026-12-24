'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('demo', {
  followColor: callback => {
    ipcRenderer.on('demo:tint', (_, key) => callback(key));
    ipcRenderer.invoke('demo:color').then(callback);
  },
  send: (event, detail = {}) => ipcRenderer.send('demo:send', event, detail)
});
