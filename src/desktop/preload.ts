import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridge, MenuItemId } from '../platform/desktop.ts';

const call =
  (name: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`files:${name}`, ...args);

contextBridge.exposeInMainWorld('quartzerDesktop', {
  files: {
    choose: call('choose'),
    saveAs: call('saveAs'),
    read: call('read'),
    write: call('write'),
    watch: call('watch'),
    remember: call('remember'),
    recall: call('recall'),
    onChange: (listener) =>
      void ipcRenderer.on('files:changed', (_, path: string, text: string | null) =>
        listener(path, text),
      ),
  },
  onMenu: (listener) => void ipcRenderer.on('menu', (_, item: MenuItemId) => listener(item)),
  onClosing: (keep) =>
    void ipcRenderer.on('closing', () => {
      keep().then(
        (kept) => ipcRenderer.send('closing:answer', kept),
        () => ipcRenderer.send('closing:answer', false),
      );
    }),
} satisfies DesktopBridge);
