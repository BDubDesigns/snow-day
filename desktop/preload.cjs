// The one way the page and the app talk. src/view/app.ts says what each of these is for.
const { contextBridge, ipcRenderer } = require('electron');

const { saves, hasStore } = ipcRenderer.sendSync('start');

contextBridge.exposeInMainWorld('desktopApp', {
  saves,
  hasStore,
  keep: (name, text) => ipcRenderer.send('keep', name, text),
  quit: () => ipcRenderer.send('quit'),
  fill: (on) => ipcRenderer.send('fill', on),
  onFill: (hear) => ipcRenderer.on('filled', (_, on) => hear(on)),
  restart: () => ipcRenderer.send('restart'),
  store: () => ipcRenderer.send('store'),
  earn: (id) => ipcRenderer.send('earn', id),
});
