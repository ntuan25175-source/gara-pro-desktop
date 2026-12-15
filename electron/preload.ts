import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('garapro', {
  api: (method: string, ...args: any[]) => ipcRenderer.invoke('api', method, args),
  printHtml: (html: string, options?: any) => ipcRenderer.invoke('print:html', html, options),
  savePdf: (html: string, options?: any) => ipcRenderer.invoke('print:pdf', html, options),
  saveBinary: (name: string, data: Uint8Array, filters?: any[]) => ipcRenderer.invoke('file:saveBinary', name, data, filters),
  saveText: (name: string, text: string, filters?: any[]) => ipcRenderer.invoke('file:saveText', name, text, filters),
  dbInfo: () => ipcRenderer.invoke('db:info'),
  openDataFolder: () => ipcRenderer.invoke('db:openFolder'),
  backup: () => ipcRenderer.invoke('db:backup'),
  restore: () => ipcRenderer.invoke('db:restore'),
  updaterConfig: () => ipcRenderer.invoke('updater:getConfig'),
  updaterCheck: (repo?: string) => ipcRenderer.invoke('updater:check', repo),
  updaterInstall: (downloadUrl: string, assetName: string) => ipcRenderer.invoke('updater:install', downloadUrl, assetName),
  onUpdaterProgress: (cb: (pct: number) => void) => {
    const handler = (_e: any, pct: number) => cb(pct);
    ipcRenderer.on('updater:progress', handler);
    return () => ipcRenderer.removeListener('updater:progress', handler);
  }
});
