import type { Locator, Page } from '@playwright/test';
import { expect, project, start, stats, test } from './app.ts';

const drag = async (page: Page, what: Locator, dx: number, dy: number) => {
  const b = (await what.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
};

test('knob, filter graph and fader: each drag is one undo step', async ({ page }) => {
  await start(page, 'One-shot');
  await page.getByRole('radio', { name: 'Devices' }).click();
  const synth = async () => (await project(page)).devices[0]!.params as Record<string, number>;
  const { revision } = await project(page);
  const before = await synth();

  await drag(page, page.getByRole('slider', { name: 'Synth Sustain knob' }), 0, 40);
  expect((await synth()).sustain).toBeLessThan(0.5);
  expect((await project(page)).revision).toBe(revision + 1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await synth()).toEqual(before);

  await drag(page, page.locator('[data-graph="filter"]'), -40, -10);
  const after = await synth();
  expect(after.cutoff).toBeLessThan(2000);
  expect(after.resonance).toBeGreaterThan(before.resonance!);
  expect((await project(page)).revision).toBe(revision + 3);

  await page.getByRole('radio', { name: 'Mixer' }).click();
  const fader = page.getByRole('slider', { name: 'SFX volume fader' });
  await drag(page, fader, 0, 40);
  const { gain } = (await project(page)).tracks[0]!;
  expect(gain).toBeLessThan(-5);
  expect((await project(page)).revision).toBe(revision + 4);
  await fader.press('ArrowUp');
  expect((await project(page)).tracks[0]!.gain).toBeCloseTo(gain + 0.1, 5);
  await fader.dblclick();
  expect((await project(page)).tracks[0]!.gain).toBe(0);
});

test('play and stop are two keys; stop again goes back to the beginning', async ({ page }) => {
  await start(page, 'Loop');
  await page.locator('.ruler-labels').click({ position: { x: 120, y: 10 } });
  await page.getByTestId('play').click();
  await expect.poll(async () => (await stats(page)).playing).toBe(true);
  await page.getByTestId('play').click();
  expect((await stats(page)).playing).toBe(true);
  await page.getByTestId('stop').click();
  expect(await stats(page)).toMatchObject({ playing: false, seconds: 2 });
  await page.getByTestId('stop').click();
  expect((await stats(page)).seconds).toBe(0);
});
