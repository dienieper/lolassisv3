const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('lolClient', {
  getStatus: () => ipcRenderer.invoke('lol:get-status'),
  getRunePages: () => ipcRenderer.invoke('lol:get-rune-pages'),
  importRunes: page => ipcRenderer.invoke('lol:import-runes', page),
  importItems: itemSet => ipcRenderer.invoke('lol:import-items', itemSet),
  getBuildRecommendations: request => ipcRenderer.invoke('build:get-recommendations', request)
});
