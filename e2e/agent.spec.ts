import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { addNote, expect, project, start, test } from './app.ts';

const run = promisify(execFile);
const cli = async (...args: string[]) =>
  JSON.parse((await run('node_modules/.bin/tsx', ['src/cli/main.ts', ...args])).stdout);

test('save, inspect and dry-run on the command line, adopt in the page, undo once', async ({
  page,
}) => {
  await start(page, 'One-shot');
  await addNote(page, 0.01);
  await page.getByRole('radio', { name: 'Devices' }).click();
  await page.getByRole('button', { name: 'Vary Decay in the candidates' }).click();
  const saving = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+s');
  const file = join(await mkdtemp(join(tmpdir(), 'quartzer-e2e-')), 'a.quartzer.json');
  await (await saving).saveAs(file);

  const seen = await cli('inspect', file);
  const generatorId = seen.generators[0].id;
  const batch = {
    expectedRevision: seen.revision,
    label: 'Quieter, longer',
    commands: [
      { op: 'track.update', trackId: 'sfx', gain: -9 },
      {
        op: 'variation.setItem',
        generatorId,
        deviceId: 'sfx-synth',
        param: 'decay',
        min: 0.5,
        max: 2,
      },
    ],
  };
  const edits = `${file}.edits.json`;
  await writeFile(edits, JSON.stringify(batch));
  const dry = await cli('apply', file, edits, '--dry-run');
  expect(dry.changes.map((c: { path: string }) => c.path)).toEqual(
    expect.arrayContaining(['gain']),
  );
  expect(JSON.parse(await readFile(file, 'utf8')).revision).toBe(seen.revision);

  const before = await project(page);
  const openEdits = async () => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: 'Apply edit file…' }).click();
  };
  const apply = page.getByRole('button', { name: 'Apply', exact: true });
  await openEdits();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a file…' }).click();
  await (await chooser).setFiles(edits);
  await expect(page.getByRole('row', { name: /gain/ })).toContainText('-9');
  expect(await project(page)).toEqual(before);
  await apply.click();
  const after = await project(page);
  expect(after.tracks[0]!.gain).toBe(-9);
  await page.getByTestId('undo').click();
  const undone = await project(page);
  expect({ ...undone, revision: 0 }).toEqual({ ...before, revision: 0 });

  // the same file again is for an old revision; an unknown id refuses the whole batch
  await openEdits();
  const text = page.getByRole('textbox', { name: 'Edits as JSON' });
  await text.fill(JSON.stringify(batch));
  await expect(page.getByRole('alert')).toContainText('the edits are for revision');
  await expect(apply).toBeDisabled();
  await text.fill(
    JSON.stringify({
      expectedRevision: undone.revision,
      commands: [batch.commands[0], { op: 'track.update', trackId: 'ghost', gain: 0 }],
    }),
  );
  await expect(page.getByRole('alert')).toContainText('track "ghost" does not exist');
  await expect(apply).toBeDisabled();
  expect(await project(page)).toEqual(undone);
});

test('a file that differs from the browser asks before it replaces it', async ({ page }) => {
  await start(page, 'One-shot');
  const saving = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+s');
  const file = await (await saving).path();
  await addNote(page, 0.01);
  const mine = await project(page);
  const open = async () => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: 'Open…' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file…' }).click();
    await (await chooser).setFiles(file);
  };
  await open();
  await page.getByRole('button', { name: 'Keep this browser’s' }).click();
  expect(await project(page)).toEqual(mine);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await open();
  await page.getByRole('button', { name: 'Open the file' }).click();
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.getByTestId('save-status')).toContainText('Saved in browser');
});

test('two tabs do not overwrite each other', async ({ page, context }) => {
  await start(page, 'One-shot');
  await expect(page.getByTestId('save-status')).toContainText('Saved in browser');
  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Add track' }).click();
  await expect(other.getByTestId('save-status')).toContainText('Saved in browser');
  await page.getByRole('button', { name: 'Mute SFX' }).click();
  await expect(page.getByRole('dialog')).toContainText('changed in another tab');
  await page.getByRole('button', { name: 'Use the other' }).click();
  await expect(page.locator('.track-header')).toHaveCount(2);
});
