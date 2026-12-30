// Ponte para a atualização pelo GitHub (mesmos nomes do app de Android: window.UpdNative)
const { contextBridge, ipcRenderer } = require('electron');
const call = (fn) => (...a) => ipcRenderer.sendSync('upd', fn, ...a);
contextBridge.exposeInMainWorld('UpdNative', {
  shell: call('shell'), active: call('active'), rolledBack: call('rolledBack'), begin: call('begin'),
  put: call('put'), finish: call('finish'), ok: call('ok'), reset: call('reset'),
  reload: () => ipcRenderer.send('upd-reload'),
});
