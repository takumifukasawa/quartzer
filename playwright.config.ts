import { defineConfig } from '@playwright/test';

const url = (port: number) => `http://127.0.0.1:${port}`;
const vite = 'node_modules/.bin/vite';

/** The real app in Chrome: everything against the production build, one test against the dev server. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // on a busy machine Chrome can take 10 s to draw its first frame: docs/learnings.md
  workers: 2,
  timeout: 60_000,
  use: {
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] },
  },
  projects: [
    { name: 'build', testIgnore: ['dev.spec.ts', 'desktop.spec.ts'], use: { baseURL: url(5211) } },
    // starts Electron on the same build; needs no server, only the files made for it
    { name: 'desktop', testMatch: 'desktop.spec.ts' },
    { name: 'dev', testMatch: 'dev.spec.ts', use: { baseURL: url(5212) } },
  ],
  webServer: [
    {
      command: `${vite} build && ${vite} build -c vite.desktop.config.ts && exec ${vite} preview`,
      url: url(5211),
      reuseExistingServer: false,
    },
    {
      // runs beside the dev server a person has open (5210)
      command: `exec ${vite} --port 5212 --strictPort --bypass-lock`,
      url: url(5212),
      reuseExistingServer: false,
    },
  ],
});
