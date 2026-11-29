import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('omni', {
  state: () => ipcRenderer.invoke('conn:state'),
  connect: (mode: string) => ipcRenderer.invoke('conn:connect', mode),
  switchMode: (mode: string, discardUnsaved = false) => ipcRenderer.invoke('conn:switch', mode, discardUnsaved),
  disconnect: () => ipcRenderer.invoke('conn:disconnect'),
  run: (line: string, confirmed = false) => ipcRenderer.invoke('conn:run', line, confirmed),
  openBackups: () => ipcRenderer.invoke('app:openBackups'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateAvailable: (cb: (info: { version: string }) => void) => ipcRenderer.on('update:available', (_e, info) => cb(info)),
});
