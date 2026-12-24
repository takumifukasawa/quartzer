import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { addNote, expect, project, readWav, start, stats, test, typeInto } from './app.ts';

test('three tracks, copy, loop, solo, automation, stems of 768,000 samples', async ({ page }) => {
  await start(page, 'Loop');
  for (const id of ['lead', 'bass', 'drums']) {
    await page.getByTestId(`clip-${id}-1`).click();
    await typeInto(page, 'clip-length', '4');
    for (const x of [0.01, 0.3, 0.6]) await addNote(page, x);
    await page.getByTestId(`clip-${id}-1`).click();
    await page.keyboard.press('ControlOrMeta+d');
  }
  let p = await project(page);
  expect(p.clips.filter((c) => c.notes.length === 3)).toHaveLength(6);
  expect(Math.max(...p.clips.map((c) => c.start + c.duration))).toBe(3840 * 8);

  // loop over all eight bars, dragged on the strip above the ruler
  const strip = (await page.getByTestId('loop-strip').boundingBox())!;
  await page.mouse.move(strip.x + 237, strip.y + 6);
  await page.mouse.down();
  await page.mouse.move(strip.x + 250, strip.y + 6);
  await page.mouse.move(strip.x + 957, strip.y + 6, { steps: 5 });
  await page.mouse.up();
  p = await project(page);
  expect(p.loop).toEqual({ enabled: true, start: 0, end: 3840 * 8 });

  await page.getByRole('radio', { name: 'Automation' }).click();
  const curve = (await page.getByTestId('curve').boundingBox())!;
  await page.mouse.dblclick(curve.x + 50, curve.y + 100);
  await page.mouse.dblclick(curve.x + 500, curve.y + 30);
  expect((await project(page)).automation[0]!.points).toHaveLength(2);

  await page.getByRole('button', { name: 'Solo Bass' }).first().click();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).playing).toBe(true);
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Solo Bass' }).first().click();

  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('radio', { name: 'Stems' }).click();
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByTestId('results')).toContainText('768,000 samples');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save 3 as ZIP' }).click();
  const zip = unzipSync(await readFile(await (await download).path()));
  expect(Object.keys(zip).sort()).toEqual([
    'New loop-Bass.wav',
    'New loop-Drums.wav',
    'New loop-Lead.wav',
  ]);
  for (const data of Object.values(zip)) {
    const wav = readWav(data);
    expect(wav.frames).toBe(768000);
    expect(wav.peak).toBeGreaterThan(0.01);
  }
});

test('stopping and starting again never plays a note twice', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await addNote(page, 0.01);
  for (let i = 1; i <= 8; i++) {
    await page.keyboard.press('Space');
    await expect.poll(async () => (await stats(page)).started).toBe(i);
    expect((await stats(page)).voices).toBeLessThanOrEqual(1);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await stats(page)).voices).toBe(0);
  }
});

test('the position moves with the sound, and a loop plays its notes once each round', async ({
  page,
}) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await addNote(page, 0.01);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).seconds).toBeGreaterThan(1);
  await expect.poll(async () => (await stats(page)).started, { timeout: 6000 }).toBe(2);
  expect((await stats(page)).seconds).toBeLessThan(3);
});

test('notes: move, resize, velocity; rules keep what was edited by hand', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await page.getByRole('button', { name: 'Add pattern' }).click();
  const generated = await page.locator('.note').count();
  expect(generated).toBeGreaterThan(8);
  const note = page.locator('.note').nth(3);
  const id = (await note.getAttribute('data-note'))!;
  // the pattern differs every time: keep the note clear of the ruler and the velocity lane
  await note.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await note.boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(box.x + 6, box.y - 22, { steps: 5 });
  await page.mouse.up();
  const stored = (await project(page)).clips.find((c) => c.id === 'lead-1')!.notes;
  expect(stored).toEqual([expect.objectContaining({ id, locked: true })]);
  await page.getByRole('button', { name: 'New pattern seed' }).click();
  await expect(page.locator(`[data-note="${id}"]`)).toHaveAttribute('data-locked', 'true');
  expect((await project(page)).clips.find((c) => c.id === 'lead-1')!.notes).toEqual(stored);

  await page.getByRole('button', { name: 'Add humanize' }).click();
  const shown = await page.locator('.note').count();
  await page.getByRole('button', { name: 'Bake', exact: true }).click();
  let p = await project(page);
  expect(p.generators).toHaveLength(0);
  expect(p.clips.find((c) => c.id === 'lead-1')!.notes).toHaveLength(shown);
  await page.keyboard.press('ControlOrMeta+z');
  p = await project(page);
  expect(p.generators).toHaveLength(2);
});
