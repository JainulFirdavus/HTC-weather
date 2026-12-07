// Small, safe bridge between the page and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('flip', {
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setPlace: (place) => ipcRenderer.invoke('set-place', place),
  setWorldCities: (list) => ipcRenderer.invoke('set-world-cities', list),
  showMenu: () => ipcRenderer.send('show-menu'),
  focusWindow: () => ipcRenderer.send('focus-window'),
  onSettings: (cb) => ipcRenderer.on('settings', (_e, s) => cb(s)),
  onOpenSearch: (cb) => ipcRenderer.on('open-search', () => cb()),
  onRefresh: (cb) => ipcRenderer.on('refresh', () => cb()),
  onAddWorldClock: (cb) => ipcRenderer.on('add-world-clock', () => cb()),
  onTestAnimations: (cb) => ipcRenderer.on('test-animations', () => cb()),
});
