import { defineConfig } from '@playwright/test';

const url = (port: number) => `http://127.0.0.1:${port}`;
const vite = 'node_modules/.bin/vite';

/** The real app in Chrome: everything against the production build, one test against the dev server. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  use: {
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] },
  },
  projects: [
    { name: 'build', testIgnore: 'dev.spec.ts', use: { baseURL: url(5211) } },
    { name: 'dev', testMatch: 'dev.spec.ts', use: { baseURL: url(5212) } },
  ],
  webServer: [
    {
      command: `${vite} build && exec ${vite} preview`,
      url: url(5211),
      reuseExistingServer: false,
    },
    {
      command: `exec ${vite} --port 5212 --strictPort`,
      url: url(5212),
      reuseExistingServer: false,
    },
  ],
});
