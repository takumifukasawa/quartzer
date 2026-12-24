import { createBrowserPlatform } from './browser.ts';
import type { Platform, ProjectFiles } from './types.ts';

/** What the preload script puts on `window` in the desktop app. */
export type DesktopBridge = {
  files: ProjectFiles;
  /** items of the application menu that the page carries out */
  onMenu: (listener: (item: MenuItemId) => void) => void;
  /** the window is about to close; the answer says whether everything is kept */
  onClosing: (keep: () => Promise<boolean>) => void;
};
export type MenuItemId = 'start' | 'open' | 'save' | 'save-as';

declare global {
  interface Window {
    quartzerDesktop?: DesktopBridge;
  }
}

/** Projects live in files. The working copy, with changes not yet in the file, stays in IndexedDB. */
export const createDesktopPlatform = (bridge: DesktopBridge): Platform => ({
  ...createBrowserPlatform(),
  files: bridge.files,
});
