const { contextBridge, ipcRenderer } = require('electron');

/* ------------------------------ api ------------------------------ */
const on = (channel, callback) => ipcRenderer.on(channel, (_e, ...args) => callback(...args));

contextBridge.exposeInMainWorld('api', {
  listSources: () => ipcRenderer.invoke('sources:list'),
  listDisplays: () => ipcRenderer.invoke('displays:list'),
  prepareRecord: (options) => ipcRenderer.invoke('record:prepare', options),
  saveRecord: (data) => ipcRenderer.invoke('record:save', data),
  setRecordState: (state) => ipcRenderer.send('record:state', state),
  recordCancelled: () => ipcRenderer.send('record:cancelled'),
  takeShot: (mode) => ipcRenderer.invoke('shot:take', mode),
  listHistory: () => ipcRenderer.invoke('history:list'),
  openFile: (file) => ipcRenderer.invoke('file:open', file),
  revealFile: (file) => ipcRenderer.invoke('file:reveal', file),
  trashFile: (file) => ipcRenderer.invoke('file:trash', file),
  openFolder: () => ipcRenderer.invoke('folder:open'),
  chooseFolder: () => ipcRenderer.invoke('folder:choose'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  setShortcuts: (shortcuts) => ipcRenderer.invoke('shortcuts:set', shortcuts),
  defaultShortcuts: () => ipcRenderer.invoke('shortcuts:defaults'),
  failedShortcuts: () => ipcRenderer.invoke('shortcuts:failed'),
  suspendShortcuts: () => ipcRenderer.send('shortcuts:suspend'),
  resumeShortcuts: () => ipcRenderer.send('shortcuts:resume'),
  onCommand: (callback) => on('command', callback),
  onHistoryChanged: (callback) => on('history:changed', callback),

  barReady: () => ipcRenderer.send('bar:ready'),
  barCommand: (command) => ipcRenderer.send('bar:command', command),
  onBarState: (callback) => on('bar:state', callback),

  onRegionInit: (callback) => on('region:init', callback),
  regionDone: (rect) => ipcRenderer.send('region:done', rect),
  regionReady: () => ipcRenderer.send('region:ready'),

  onPinInit: (callback) => on('pin:init', callback),
  pinMove: (position) => ipcRenderer.send('pin:move', position),
  pinClose: () => ipcRenderer.send('pin:close'),
});
