import type { DesktopBridge } from '../platform/desktop.ts';
import type { App } from './app.ts';

/** Joins the page to the desktop window: its menu, its closing, and coming back to it. */
export function connectDesktop(app: App, bridge: DesktopBridge): void {
  bridge.onMenu((item) => {
    if (document.querySelector('dialog[open]')) return;
    if (item === 'save') void app.save();
    else if (item === 'save-as') void app.saveAs();
    else app.view.set({ dialog: item });
  });
  bridge.onClosing(async () => {
    await app.autosave.flush();
    return app.autosave.get().status === 'saved';
  });
  // the person may come from the program that changed the file: look at once
  window.addEventListener('focus', () => void app.file?.check());
}
