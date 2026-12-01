// Bridge between the editor page and the desktop shell. The page gets only these calls, not Node.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  ready: () => ipcRenderer.invoke('ready'),                 // file this window was launched with, if any
  open: () => ipcRenderer.invoke('open'),                   // native Open dialog
  read: (path) => ipcRenderer.invoke('read', path),         // read a dropped file
  pathFor: (file) => webUtils.getPathForFile(file),
  saveAs: (suggested) => ipcRenderer.invoke('saveAs', suggested),
  write: (path, text) => ipcRenderer.invoke('write', path, text),
  preview: (html) => ipcRenderer.invoke('preview', html),   // open in the default browser
  setState: (state) => ipcRenderer.send('state', state),
  close: () => ipcRenderer.send('close'),
  onAction: (cb) => ipcRenderer.on('action', (_e, name) => cb(name)),
});
