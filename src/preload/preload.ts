import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { McApi } from '../shared/types';

const api: McApi = {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  on: (channel, listener) => {
    ipcRenderer.on(channel, (_event, ...args) => (listener as (...a: unknown[]) => void)(...args));
  },
  pathFor: file => {
    try { return webUtils.getPathForFile(file); } catch { return ''; }
  },
};

contextBridge.exposeInMainWorld('mcApi', api);
