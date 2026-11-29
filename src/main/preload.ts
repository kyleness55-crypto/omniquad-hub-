import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('omni', {
  state: () => ipcRenderer.invoke('conn:state'),
  connect: (mode: string) => ipcRenderer.invoke('conn:connect', mode),
  switchMode: (mode: string, discardUnsaved = false) => ipcRenderer.invoke('conn:switch', mode, discardUnsaved),
  disconnect: () => ipcRenderer.invoke('conn:disconnect'),
  run: (line: string, confirmed = false) => ipcRenderer.invoke('conn:run', line, confirmed),
  openBackups: () => ipcRenderer.invoke('app:openBackups'),
  backups: () => ipcRenderer.invoke('lib:backups'),
  readBackup: (name: string) => ipcRenderer.invoke('lib:readBackup', name),
  compare: (older: string, newer: string) => ipcRenderer.invoke('lib:compare', older, newer),
  logs: () => ipcRenderer.invoke('lib:logs'),
  journal: () => ipcRenderer.invoke('lib:journal'),
  addNote: (text: string) => ipcRenderer.invoke('lib:addNote', text),
  importFiles: () => ipcRenderer.invoke('lib:import'),
  parts: () => ipcRenderer.invoke('lib:parts'),
  openLink: (url: string) => ipcRenderer.invoke('lib:openLink', url),
  home: () => ipcRenderer.invoke('lib:home'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateAvailable: (cb: (info: { version: string }) => void) => ipcRenderer.on('update:available', (_e, info) => cb(info)),
});
