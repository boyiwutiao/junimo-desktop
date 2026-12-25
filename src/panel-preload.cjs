'use strict';
const {contextBridge,ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('cottage',{
  request:(type,data)=>ipcRenderer.invoke('desk:request',type,data),
  listen:fn=>ipcRenderer.on('desk:event',(_,message)=>fn(message))
});
