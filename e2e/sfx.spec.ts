import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { addNote, expect, project, readWav, start, stats, test, typeInto } from './app.ts';

test('from an empty screen to a WAV: add, hear, stop, save, reload, export', async ({ page }) => {
  await start(page, 'Empty');
  await page.getByRole('button', { name: 'Add track' }).click();
  await page.getByRole('radio', { name: 'Seconds' }).click();
  await page.getByRole('button', { name: 'Add clip' }).click();
  await addNote(page, 0.01);
  expect((await project(page)).clips[0]!.notes).toHaveLength(1);

  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).started).toBe(1);
  // playback ends by itself after the last clip
  await expect.poll(async () => (await stats(page)).playing).toBe(false);

  await expect(page.getByTestId('save-status')).toContainText('Saved in browser');
  const before = await project(page);
  await page.reload();
  await expect(page.locator('.note')).toHaveCount(1);
  expect(await project(page)).toEqual(before);

  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Render' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save WAV' }).click();
  const wav = readWav(await readFile(await (await download).path()));
  expect(wav).toMatchObject({ channels: 2, rate: 48000, bits: 16 });
  expect(wav.peak).toBeGreaterThan(0.02);
  expect(wav.peak).toBeLessThan(1);
});

test('candidates: repeatable, lock, adopt, undo, keep, export four', async ({ page }) => {
  await start(page, 'One-shot');
  await addNote(page, 0.01);
  await page.getByRole('radio', { name: 'Devices' }).click();
  for (const p of ['Decay', 'Noise', 'Cutoff'])
    await page.getByRole('button', { name: `Vary ${p} in the candidates` }).click();
  await typeInto(page, 'seed', '77');
  const values = (i: number) => page.getByTestId(`candidate-${i}`).locator('dl').innerText();
  const all = async () => Promise.all([0, 1, 2, 3].map(values));
  const first = await all();
  expect(new Set(first).size).toBe(4);
  await typeInto(page, 'seed', '78');
  expect(await all()).not.toEqual(first);
  await typeInto(page, 'seed', '77');
  expect(await all()).toEqual(first);

  await page.getByRole('button', { name: 'Lock Synth Decay at its value' }).click();
  await page.getByRole('button', { name: 'New candidates seed' }).click();
  for (const text of await all()) expect(text).toMatch(/Decay\s+200 ms/);

  // listening changes nothing in the project
  const revision = (await project(page)).revision;
  await page.getByRole('button', { name: 'Play candidate 3' }).click();
  expect((await project(page)).revision).toBe(revision);

  const synth = (await project(page)).devices[0]!.params;
  await page.getByTestId('candidate-2').getByRole('button', { name: 'Keep' }).click();
  await page.getByTestId('candidate-2').getByRole('button', { name: 'Adopt' }).click();
  const adopted = await project(page);
  const saved = adopted.generators.flatMap((g) => (g.type === 'variation' ? g.saved : []))[0]!;
  for (const v of saved.values) expect(adopted.devices[0]!.params[v.param]).toBe(v.value);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await project(page)).devices[0]!.params).toEqual(synth);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export 4' }).click();
  const zip = unzipSync(await readFile(await (await download).path()));
  expect(Object.keys(zip)).toHaveLength(4);
  for (const wav of Object.values(zip)) expect(readWav(wav).peak).toBeGreaterThan(0.01);
});

test('typing is not a shortcut, and a drag is one undo step', async ({ page }) => {
  await start(page, 'One-shot');
  const name = page.getByRole('textbox', { name: 'Project name' });
  await name.fill('Coin up');
  await name.press('Space');
  expect((await stats(page)).playing).toBe(false);
  await name.press('Enter');
  expect((await project(page)).name).toBe('Coin up');

  const gain = page.getByTestId('gain-sfx').getByRole('spinbutton');
  const box = (await gain.boundingBox())!;
  const { revision } = await project(page);
  await page.mouse.move(box.x + box.width * 0.6, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + 8, { steps: 12 });
  await page.mouse.up();
  const after = await project(page);
  expect(after.revision).toBe(revision + 1);
  expect(after.tracks[0]!.gain).toBeLessThan(-5);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await project(page)).tracks[0]!.gain).toBe(0);
});
