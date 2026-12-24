import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { expect, test } from 'vitest';

const root = join(import.meta.dirname, '../src');
/** what each layer may import from, besides itself */
const ALLOWED: Record<string, string[]> = {
  project: [],
  procedural: ['project'],
  commands: ['procedural', 'project'],
  engine: ['procedural', 'project'],
  platform: ['project'],
  desktop: ['platform'],
  cli: ['engine', 'commands', 'procedural', 'project'],
  editor: ['engine', 'platform', 'commands', 'procedural', 'project'],
};
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) =>
  /\/.*\.tsx?$/.test(f),
);
const imports = files.flatMap((file) =>
  [...readFileSync(join(root, file), 'utf8').matchAll(/(?:from|import) '([^']+)'/g)].map((m) => ({
    file,
    from: m[1] as string,
  })),
);

test('layers import only from the layers below them', () => {
  expect(imports.length).toBeGreaterThan(100);
  const wrong = imports.filter(({ file, from }) => {
    if (!from.startsWith('.')) return false;
    const [own] = file.split('/');
    const [to] = relative(root, join(root, dirname(file), from)).split('/');
    return own !== to && !ALLOWED[own as string]?.includes(to as string);
  });
  expect(wrong).toEqual([]);
});

test('only the desktop layer knows Electron and Node files', () => {
  const wrong = imports.filter(
    ({ file, from }) =>
      (from === 'electron' && !file.startsWith('desktop/')) ||
      (from.startsWith('node:') && !/^(desktop|cli)\//.test(file)),
  );
  expect(wrong).toEqual([]);
});

test('the engine core does not know the live player, and only the kit knows vernia-ui', () => {
  const wrong = imports.filter(
    ({ file, from }) =>
      (from.includes('live/') && file.startsWith('engine/')) ||
      (from.startsWith('vernia-ui') &&
        !file.startsWith('editor/kit/') &&
        from !== 'vernia-ui/styles.css') ||
      (from.startsWith('react') && !file.startsWith('editor/')),
  );
  expect(wrong).toEqual([]);
});
