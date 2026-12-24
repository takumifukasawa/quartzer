import type { Page } from '@playwright/test';
import { encodeWav } from '../src/engine/wav.ts';
import { expect, project, start, stats, test } from './app.ts';

/** a decaying tone with another one on the right */
const wav = (hz: number, seconds = 1) => {
  const tone = (f: number) =>
    Float32Array.from(
      { length: 48000 * seconds },
      (_, i) => 0.6 * Math.sin((2 * Math.PI * f * i) / 48000) * Math.exp((-3 * i) / 48000),
    );
  return Buffer.from(encodeWav(tone(hz), tone(hz * 1.5), 48000));
};
const choose = async (page: Page, open: () => Promise<void>, name: string, buffer: Buffer) => {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles({ name, mimeType: 'audio/wav', buffer });
};
const drop = (page: Page, selector: string, files: Record<string, Buffer>) =>
  page.evaluate(
    ({ to, list }) => {
      const dataTransfer = new DataTransfer();
      for (const [name, data] of list) {
        const content = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        dataTransfer.items.add(new File([content], name, { type: 'audio/wav' }));
      }
      const target = document.querySelector(to)!;
      const box = target.getBoundingClientRect();
      const at = { clientX: box.left + 240, clientY: box.top + 10 };
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer, ...at }));
    },
    {
      to: selector,
      list: Object.entries(files).map(([name, b]) => [name, b.toString('base64')] as const),
    },
  );

test('WAV file: import, hear it, choose its part, replace it, drop one, undo', async ({ page }) => {
  await start(page, 'Loop');
  const fromMenu = async () => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: 'Import WAV file…' }).click();
  };
  await choose(page, fromMenu, 'broken.wav', Buffer.from('nothing'));
  await expect(page.getByRole('alert')).toContainText('broken.wav: This is not a WAV file');

  await choose(page, fromMenu, 'Vocal take.wav', wav(220));
  const load = page.getByRole('button', { name: 'Load WAV file', exact: true });
  await expect(load).toHaveText('Vocal take');
  let p = await project(page);
  expect(p.tracks.at(-1)!.name).toBe('Vocal take');
  expect(p.clips.at(-1)).toMatchObject({ timeBase: 'seconds', duration: 1, start: 0 });
  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).voices).toBeGreaterThan(0);
  await page.keyboard.press('Space');

  const handle = (await page.locator('[data-handle="end"]').boundingBox())!;
  await page.mouse.move(handle.x + 5, handle.y + 20);
  await page.mouse.down();
  await page.mouse.move(handle.x - 60, handle.y + 20, { steps: 4 });
  await page.mouse.up();
  const end = Number((await project(page)).devices.at(-1)!.params.end);
  expect(end).toBeGreaterThan(0.4);
  expect(end).toBeLessThan(0.9);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sampler.png` });

  await choose(page, () => load.click(), 'Bell.wav', wav(880, 2));
  await expect(load).toHaveText('Bell');
  p = await project(page);
  expect(p.samples.map((s) => s.name)).toEqual(['Bell']);
  expect(p.devices.at(-1)!.params.end).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(load).toHaveText('Vocal take');

  await drop(page, '[data-sampler]', { 'Drop.wav': wav(300) });
  await expect(load).toHaveText('Drop');
  await drop(page, '.lanes', { 'Hit.wav': wav(500, 0.5) });
  await expect(load).toHaveText('Hit');
  p = await project(page);
  expect(p.tracks).toHaveLength(5);
  // 240 px at 60 px/s are four seconds: the third bar
  expect(p.clips.at(-1)!.start).toBe(3840 * 2);

  await expect(page.locator('.save-status')).toContainText('Saved');
  await page.reload();
  await expect(page.locator('.clip-wave')).toHaveCount(2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sampler-2.png` });
});

test('drum pads: a WAV file on one, several by name, back to the kit', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-drums-1').click();
  await page.getByRole('radio', { name: 'Devices' }).click();
  const load = page.getByRole('button', { name: 'Load WAV file', exact: true });
  await choose(page, () => load.click(), 'My kick.wav', wav(80));
  await expect(load).toHaveText('My kick');
  await expect.poll(async () => (await stats(page)).voices).toBeGreaterThan(0);
  await drop(page, '.drum-pad[data-piece="clap"]', { 'Anything.wav': wav(700) });
  await drop(page, '[data-kit]', {
    'Snare.wav': wav(200),
    'HH.wav': wav(900),
    'Voice.wav': wav(9),
  });
  await expect(page.getByRole('alert')).toContainText('Voice.wav: its name does not say');
  const pads = async () => Object.keys((await project(page)).devices.at(-1)!.pads ?? {}).sort();
  expect(await pads()).toEqual(['clap', 'closedHat', 'kick', 'snare']);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pads.png` });
  await page.getByRole('button', { name: "Back to the kit's sound" }).click();
  await expect(load).toHaveText('Load WAV…');
  expect(await pads()).toEqual(['clap', 'closedHat', 'snare']);
  expect((await project(page)).samples).toHaveLength(3);
});

test('a kit with WAV files is there in the next project, also after a reload', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-drums-1').click();
  await page.getByRole('radio', { name: 'Devices' }).click();
  await drop(page, '[data-kit]', { 'Kick.wav': wav(80), 'Snare.wav': wav(200) });
  const menu = page.getByRole('button', { name: 'Drum sound', exact: true });
  await menu.click();
  await page.getByRole('option', { name: 'Save or delete…' }).click();
  await page.getByLabel('Name of the sound').fill('Garage kit');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(menu).toHaveText('Garage kit');
  const { samples } = await project(page);

  await page.reload();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'New…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Loop' }).click();
  await page.getByTestId('clip-drums-1').click();
  await page.getByRole('radio', { name: 'Devices' }).click();
  await menu.click();
  await page.getByRole('option', { name: 'Garage kit' }).click();
  await expect(menu).toHaveText('Garage kit');
  const data = (list: typeof samples) => list.map((s) => s.data).sort();
  expect(data((await project(page)).samples)).toEqual(data(samples));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/kit.png` });
});

test('velocity layers: add a softer file, move its limit, remove it', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-drums-1').click();
  await page.getByRole('radio', { name: 'Devices' }).click();
  const list = page.getByRole('group', { name: 'Velocity layers' });
  await expect(list).toHaveCount(0);
  await drop(page, '[data-piece=kick]', { 'Hard.wav': wav(80) });
  const addSofter = () => list.getByRole('button', { name: 'Add softer…' }).click();
  await choose(page, addSofter, 'Medium.wav', wav(90));
  await expect(list.getByRole('button', { name: 'Medium', exact: true })).toBeVisible();
  await choose(page, addSofter, 'Soft.wav', wav(100));
  await expect(list.getByRole('button', { name: 'Soft', exact: true })).toBeVisible();
  const limits = async () =>
    (await project(page)).devices
      .find((d) => d.type === 'drums')!
      .layers?.map((l) => l.upTo)
      .sort((a, b) => a - b);
  expect(await limits()).toEqual([32, 64]);
  const field = list.getByRole('spinbutton', { name: 'Highest velocity of Medium' });
  const type = async (value: string) => {
    await field.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(value);
    await page.keyboard.press('Enter');
  };
  // not into the softer one, and 127 stays with the first file
  await type('10');
  expect(await limits()).toEqual([32, 33]);
  await type('127');
  expect(await limits()).toEqual([32, 126]);
  await type('80');
  const box = (await field.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 50, box.y + 8, { steps: 6 });
  await page.mouse.up();
  const dragged = (await limits())![1]!;
  expect(dragged).toBeGreaterThan(80);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await limits()).toEqual([32, 80]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/layers.png` });
  await list.getByRole('button', { name: 'Remove Soft' }).click();
  expect(await limits()).toEqual([80]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await limits()).toEqual([32, 80]);
});
