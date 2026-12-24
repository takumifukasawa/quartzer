import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import 'vernia-ui/styles.css';
import './styles/base.css';
import './styles/arrange.css';
import './styles/bottom.css';
import './styles/side.css';
import './styles/dialogs.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createProject } from '../commands/templates.ts';
import { createSyncSource } from '../engine/sync.ts';
import { createBrowserPlatform } from '../platform/browser.ts';
import { createDesktopPlatform } from '../platform/desktop.ts';
import { parseProject } from '../project/validate.ts';
import { AppContext, createApp } from './app.ts';
import { connectDesktop } from './desktop.ts';
import { installTheme } from './kit/theme.ts';
import { Shell } from './Shell.tsx';

installTheme();
const bridge = window.quartzerDesktop;
const app = createApp(
  bridge ? createDesktopPlatform(bridge) : createBrowserPlatform(),
  createProject('empty', 'none', 1),
);
if (bridge) connectDesktop(app, bridge);

/** the project opened last; one that cannot be read is left alone and the start screen opens */
async function restore(): Promise<boolean> {
  try {
    const stored = await app.platform.loadLast();
    const checked = stored && parseProject(JSON.stringify(stored.project));
    if (!checked?.ok) return false;
    await app.open(checked.value, 'storage');
    return true;
  } catch {
    return false;
  }
}
const restored = await restore();
if (!restored) app.view.set({ dialog: 'start' });

/** read-only view of the running project for other programs in the page */
const quartzer = {
  ...createSyncSource(app.session.current, () => ({
    playing: app.player.get().playing,
    seconds: app.position(),
  })),
  stats: app.player.stats,
};
export type QuartzerWindow = { quartzer: typeof quartzer };
Object.assign(window, { quartzer } satisfies QuartzerWindow);

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <AppContext value={app}>
      <Shell first={!restored} />
    </AppContext>
  </StrictMode>,
);
