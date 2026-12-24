import { defineConfig } from 'vite';

/** The two scripts Electron runs: its main process and the preload. The page is the normal build. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: true,
    outDir: 'dist-desktop',
    target: 'node24',
    rolldownOptions: {
      input: { main: 'src/desktop/main.ts', preload: 'src/desktop/preload.ts' },
      external: ['electron'],
      output: { format: 'cjs', entryFileNames: '[name].cjs' },
    },
  },
});
