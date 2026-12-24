import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { _electron, type ElectronApplication, expect, test } from '@playwright/test';
import { addNote, project, readWav, stats } from './app.ts';

const run = promisify(execFile);
const launch = async (dir: string) => {
  const app = await _electron.launch({
    args: ['.', '--mute-audio'],
    env: { ...process.env, QUARTZER_TEST: '1', QUARTZER_USER_DATA: join(dir, 'app') } as Record<
      string,
      string
    >,
  });
  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return { app, page, errors };
};
/** answers the next file dialogs, which only a person could */
const answer = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
  }, path);

test('the desktop app: a real file, changes from outside, a restart, a WAV', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'quartzer-desktop-'));
  const file = join(dir, 'jump.quartzer.json');
  const onDisk = async () => JSON.parse(await readFile(file, 'utf8'));
  const apply = async (gain: number) => {
    const edits = join(dir, 'edits.json');
    const { revision } = await onDisk();
    const commands = [{ op: 'track.update', trackId: 'sfx', gain }];
    await writeFile(edits, JSON.stringify({ expectedRevision: revision, commands }));
    await run('node_modules/.bin/tsx', [
      'src/cli/main.ts',
      'apply',
      file,
      edits,
      '--out',
      file,
      '--force',
    ]);
  };

  let { app, page, errors } = await launch(dir);
  expect(await page.evaluate(() => 'require' in window || 'process' in window)).toBe(false);
  await page.getByRole('dialog').getByRole('button', { name: 'One-shot' }).click();
  const status = () => page.getByTestId('save-status');
  await expect(status()).toHaveText('Not in a file');
  await addNote(page, 0.01);
  await answer(app, file);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(status()).toHaveText('jump.quartzer.json');
  expect(await onDisk()).toEqual(await project(page));

  // sound
  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).started).toBe(1);

  // another program edits the file: taken over, and one undo away
  await apply(-9);
  await expect.poll(async () => (await project(page)).tracks[0]!.gain).toBe(-9);
  await expect(status().getByLabel('Edited')).toHaveCount(0);
  await page.getByTestId('undo').click();
  expect((await project(page)).tracks[0]!.gain).toBe(0);
  await expect(status().getByLabel('Edited')).toHaveCount(1);

  // both changed: nothing is lost before the answer
  await apply(-3);
  const dialog = page.getByRole('dialog', { name: 'The file was changed by another program' });
  await expect(dialog).toBeVisible();
  expect((await project(page)).tracks[0]!.gain).toBe(0);
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/desktop-conflict.png` });
  await dialog.getByRole('button', { name: 'Keep yours' }).click();
  await page.keyboard.press('ControlOrMeta+s');
  await expect.poll(async () => (await onDisk()).tracks[0].gain).toBe(0);

  // closing at once keeps the last change, which is not in the file yet
  await page.getByRole('button', { name: 'Mute SFX' }).click();
  expect(errors).toEqual([]);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
  await app.waitForEvent('close').catch(() => {});
  expect((await onDisk()).tracks[0].mute).toBe(false);

  ({ app, page, errors } = await launch(dir));
  await expect(status()).toContainText('jump.quartzer.json');
  await expect(status().getByLabel('Edited')).toHaveCount(1);
  expect((await project(page)).tracks[0]!.mute).toBe(true);

  // export: the worker runs under the app's own origin
  const wav = join(dir, 'out.wav');
  await page.getByRole('button', { name: 'Mute SFX' }).click();
  await app.evaluate(({ session }, path) => {
    session.defaultSession.on('will-download', (_, item) => item.setSavePath(path));
  }, wav);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Render' }).click();
  await page.getByRole('button', { name: 'Save WAV' }).click();
  await expect.poll(async () => (await readFile(wav).catch(() => [])).length).toBeGreaterThan(44);
  expect(readWav(new Uint8Array(await readFile(wav))).peak).toBeGreaterThan(0.01);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/desktop.png` });
  expect(errors).toEqual([]);
  await app.close();
});
