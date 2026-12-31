'use strict';
/* Puente seguro renderer <-> proceso principal. El renderer no toca el disco:
   pide todo por aquí. `window.hubDesk` presente = estamos en la app de
   escritorio; ausente = la misma página abierta en un navegador (respaldo). */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hubDesk', {
  isDesk: true,
  getState: () => ipcRenderer.invoke('hub:get-state'),
  pickTablesFolder: () => ipcRenderer.invoke('hub:pick-tables-folder'),
  pickTableFiles: () => ipcRenderer.invoke('hub:pick-table-files'),
  pickGfxFolder: () => ipcRenderer.invoke('hub:pick-gfx-folder'),
  pickGfxFiles: () => ipcRenderer.invoke('hub:pick-gfx-files'),
  readFile: (full) => ipcRenderer.invoke('hub:read-file', full),
  pickImage: () => ipcRenderer.invoke('hub:pick-image'),
  pickMod: () => ipcRenderer.invoke('hub:pick-mod'),
  cachePut: (args) => ipcRenderer.invoke('hub:cache-put', args),
  cachePutCustom: (args) => ipcRenderer.invoke('hub:cache-put-custom', args),
  cacheReadCustom: (args) => ipcRenderer.invoke('hub:cache-read-custom', args),
  cacheClear: () => ipcRenderer.invoke('hub:cache-clear'),
  setLeagueName: (args) => ipcRenderer.invoke('hub:set-league-name', args),
  /* Database recordada (v2.3): copia de trabajo de las tablas en la carpeta
     de datos de la app (database.json), para restaurarla al arrancar. */
  dbSave: (json) => ipcRenderer.invoke('hub:db-save', json),
  dbLoad: () => ipcRenderer.invoke('hub:db-load'),
  dbClear: () => ipcRenderer.invoke('hub:db-clear'),
  saveProject: (args) => ipcRenderer.invoke('hub:save-project', args),
  /* Ajustes de la app (v2.2): interfaz, versiones de prueba y la versión ya
     vista del panel de Novedades; viven en ajustes.json de la app. */
  getSettings: () => ipcRenderer.invoke('hub:get-settings'),
  setSettings: (settings) => ipcRenderer.invoke('hub:set-settings', settings),
  /* Auto-actualización (v2.1): el proceso principal habla con GitHub Releases
     vía electron-updater y reenvía los eventos al renderer por onEvent. */
  update: {
    getInfo: () => ipcRenderer.invoke('hub:update-info'),
    check: () => ipcRenderer.invoke('hub:update-check'),
    download: () => ipcRenderer.invoke('hub:update-download'),
    install: () => ipcRenderer.invoke('hub:update-install'),
    /* Vía de reserva: abre la página de Releases en el navegador. El flujo
       normal es check → download → install, todo dentro de la app. */
    openReleases: () => ipcRenderer.invoke('hub:update-open-releases'),
    onEvent: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('hub:update-event', handler);
      return () => ipcRenderer.removeListener('hub:update-event', handler);
    }
  },
  /* Controles de la ventana sin marcos (barra superior propia del Hub). */
  win: {
    minimize: () => ipcRenderer.invoke('hub:win-minimize'),
    toggleMaximize: () => ipcRenderer.invoke('hub:win-toggle-maximize'),
    close: () => ipcRenderer.invoke('hub:win-close'),
    toggleFullScreen: () => ipcRenderer.invoke('hub:win-toggle-fullscreen'),
    getState: () => ipcRenderer.invoke('hub:win-state'),
    onState: (cb) => {
      const handler = (_e, payload) => cb(payload);
      ipcRenderer.on('hub:win-state-changed', handler);
      return () => ipcRenderer.removeListener('hub:win-state-changed', handler);
    }
  }
});
