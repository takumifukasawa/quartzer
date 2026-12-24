import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  Menu,
  type MenuItemConstructorOptions,
  net,
  protocol,
} from 'electron';
import type { MenuItemId } from '../platform/desktop.ts';
import { createFileStore } from './files.ts';

/** The page is served from its own origin: storage, workers and audio worklets need a real one. */
const ORIGIN = 'app://quartzer';
/** a running development server, instead of the built page */
const devUrl = process.env.QUARTZER_URL;
const pageOrigin = devUrl ? new URL(devUrl).origin : ORIGIN;
const FILTERS = [{ name: 'Quartzer project', extensions: ['json'] }];
const CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; script-src 'self' blob:";

/** under test nothing appears: no window, no Dock icon, and the person keeps the focus */
const hidden = Boolean(process.env.QUARTZER_TEST);
if (hidden && process.platform === 'darwin') app.setActivationPolicy('accessory');

app.setName('Quartzer');
if (process.env.QUARTZER_USER_DATA) app.setPath('userData', process.env.QUARTZER_USER_DATA);
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let window: BrowserWindow | null = null;

function servePage() {
  const root = join(app.getAppPath(), 'dist');
  protocol.handle('app', async (request) => {
    const { pathname } = new URL(request.url);
    const file = normalize(
      join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)),
    );
    if (!file.startsWith(root + sep)) return new Response(null, { status: 404 });
    const found = await net.fetch(pathToFileURL(file).href).catch(() => null);
    if (!found) return new Response(null, { status: 404 });
    const headers = new Headers(found.headers);
    headers.set('Content-Security-Policy', CSP);
    return new Response(found.body, { status: found.status, headers });
  });
}

function handleFiles() {
  const store = createFileStore(join(app.getPath('userData'), 'files'));
  const handle = (name: string, run: (...args: never[]) => unknown) =>
    ipcMain.handle(`files:${name}`, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!isPage(event)) throw new Error('Refused');
      return run(...(args as never[]));
    });
  handle('choose', async () => {
    if (!window) return null;
    const { filePaths } = await dialog.showOpenDialog(window, {
      properties: ['openFile'],
      filters: FILTERS,
    });
    const [path] = filePaths;
    if (!path) return null;
    store.grant(path);
    const text = await store.read(path);
    return text === null ? null : { path, text };
  });
  handle('saveAs', async (name: string, text: string) => {
    if (!window) return null;
    const { filePath } = await dialog.showSaveDialog(window, {
      defaultPath: name,
      filters: FILTERS,
    });
    if (!filePath) return null;
    store.grant(filePath);
    await store.replace(filePath, text);
    return filePath;
  });
  handle('read', store.read);
  handle('write', store.write);
  handle('watch', store.watch);
  handle('remember', store.remember);
  handle('recall', store.recall);
  store.onChange((path, text) => window?.webContents.send('files:changed', path, text));
}

const isPage = (event: IpcMainInvokeEvent | IpcMainEvent): boolean =>
  event.senderFrame !== null && event.senderFrame.origin === pageOrigin;

function buildMenu() {
  const item = (
    id: MenuItemId,
    label: string,
    accelerator: string,
  ): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: () => window?.webContents.send('menu', id),
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' } as const] : []),
      {
        label: 'File',
        submenu: [
          item('start', 'New…', 'CmdOrCtrl+N'),
          item('open', 'Open…', 'CmdOrCtrl+O'),
          { type: 'separator' },
          item('save', 'Save', 'CmdOrCtrl+S'),
          item('save-as', 'Save As…', 'Shift+CmdOrCtrl+S'),
          { type: 'separator' },
          { role: process.platform === 'darwin' ? 'close' : 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          ...(devUrl ? [{ role: 'reload' } as const] : []),
          { role: 'toggleDevTools' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  );
}

/** Lets the page finish its last save before the window goes. */
function closeWhenKept(win: BrowserWindow) {
  let asking = false;
  win.on('close', (event) => {
    if (win.webContents.isCrashed()) return;
    event.preventDefault();
    if (asking) return;
    asking = true;
    const done = (kept: boolean) => {
      clearTimeout(timer);
      ipcMain.removeListener('closing:answer', answer);
      asking = false;
      if (kept) return win.destroy();
      const choice = dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: 'The last changes could not be saved.',
        buttons: ['Cancel', 'Close without them'],
        defaultId: 0,
        cancelId: 0,
      });
      if (choice === 1) win.destroy();
    };
    const answer = (e: IpcMainEvent, kept: boolean) => isPage(e) && done(kept);
    const timer = setTimeout(() => done(false), 5000);
    ipcMain.on('closing:answer', answer);
    win.webContents.send('closing');
  });
}

async function openWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#060606',
    webPreferences: {
      preload: join(app.getAppPath(), 'dist-desktop/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // a page that is never shown has to run at full speed all the same
      backgroundThrottling: !hidden,
    },
  });
  window = win;
  win.on('closed', () => {
    window = null;
  });
  if (!hidden) win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    if (new URL(event.url).origin !== pageOrigin) event.preventDefault();
  });
  closeWhenKept(win);
  const url = devUrl ?? `${ORIGIN}/`;
  await win.loadURL(url).catch((e: unknown) => {
    dialog.showErrorBox('Quartzer could not open its page', `${url}\n${String(e)}`);
    win.destroy();
  });
}

// two running copies would write over each other's working copies
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    servePage();
    handleFiles();
    buildMenu();
    return openWindow();
  });
}
