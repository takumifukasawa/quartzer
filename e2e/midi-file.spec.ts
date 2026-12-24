import { readFile } from 'node:fs/promises';
import { addNote, expect, project, start, test } from './app.ts';

test('MIDI file: export, import into another project, undo at once', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-drums-1').click();
  await page.getByRole('button', { name: 'Add beat' }).click();
  await page.getByTestId('clip-lead-1').click();
  await addNote(page, 0.01);
  const pitch = (await project(page)).clips[0]!.notes[0]!.pitch;
  const menu = async (name: string) => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  const download = page.waitForEvent('download');
  await menu('Export as MIDI file');
  const file = await download;
  expect(file.suggestedFilename()).toBe('New loop.mid');
  const buffer = await readFile(await file.path());

  await menu('New…');
  await page.getByRole('dialog').getByRole('button', { name: 'Empty' }).click();
  await menu('Import MIDI file…');
  const choose = async (name: string, bytes: Buffer) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file…' }).click();
    await (await chooser).setFiles({ name, mimeType: 'audio/midi', buffer: bytes });
  };
  await choose('broken.mid', Buffer.from('nothing'));
  await expect(page.getByRole('alert')).toHaveText('This is not a MIDI file');
  await choose('song.mid', buffer);
  await expect(page.getByLabel('Tracks in the file')).toContainText('Drums');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/midi-import.png` });
  await page.getByRole('button', { name: 'Add 2 tracks' }).click();
  const p = await project(page);
  expect(p.tracks.map((t) => t.name)).toEqual(['Lead', 'Drums']);
  expect(p.clips[0]!.notes.map((n) => n.pitch)).toEqual([pitch]);
  expect(p.clips[1]!.notes.length).toBeGreaterThan(8);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await project(page)).tracks).toHaveLength(0);
});
