import type { Page } from '@playwright/test';
import { expect, project, start, stats, test } from './app.ts';

const width = async (page: Page) => (await page.getByTestId('notes').boundingBox())!.width;
const openClip = async (page: Page) => {
  await start(page, 'Loop');
  await page.locator('[data-clip]').first().click();
  await expect(page.getByTestId('piano-ruler')).toBeVisible();
};

test('the wheel zooms the piano roll around the pointer, and Fit shows the whole clip', async ({
  page,
}) => {
  await openClip(page);
  const before = await project(page);
  const fit = await width(page);
  const roll = (await page.locator('.piano-scroll').boundingBox())!;
  const label = page.getByTestId('piano-ruler').getByText('2', { exact: true });
  const bar2 = (await label.boundingBox())!.x;
  await page.mouse.move(bar2, roll.y + 80);
  for (const key of ['Alt', 'Control']) {
    const old = await width(page);
    await page.keyboard.down(key);
    await page.mouse.wheel(0, -100);
    await page.keyboard.up(key);
    await expect.poll(() => width(page)).toBeGreaterThan(old * 1.5);
    expect(Math.abs((await label.boundingBox())!.x - bar2)).toBeLessThan(2);
  }
  await page.locator('.piano').getByRole('button', { name: 'Fit' }).click();
  await expect.poll(() => width(page)).toBeCloseTo(fit, 0);
  expect(await project(page)).toEqual(before);
});

test('the bar above the roll zooms at its ends and scrolls in the middle', async ({ page }) => {
  await openClip(page);
  const fit = await width(page);
  const bar = page.getByTestId('piano-window');
  const drag = async (x: number, by: number) => {
    const box = (await bar.boundingBox())!;
    await page.mouse.move(box.x + (x < 0 ? box.width + x : x), box.y + 4);
    await page.mouse.down();
    await page.mouse.move(box.x + (x < 0 ? box.width + x : x) + by, box.y + 4, { steps: 6 });
    await page.mouse.up();
  };
  const full = (await bar.boundingBox())!;
  await drag(-3, -full.width / 2);
  await expect.poll(async () => (await width(page)) / fit).toBeCloseTo(2, 1);
  await drag(60, full.width / 4);
  const moved = (await bar.boundingBox())!;
  expect(moved.x - full.x).toBeCloseTo(full.width / 4, -1);
  // the other end stays where it is
  await drag(3, full.width / 4);
  await expect.poll(async () => (await width(page)) / fit).toBeCloseTo(4, 0);
  const small = (await bar.boundingBox())!;
  expect(Math.abs(small.x + small.width - moved.x - moved.width)).toBeLessThan(3);
});

test('the ruler of the piano roll sets where playback starts', async ({ page }) => {
  await openClip(page);
  const label = (await page
    .getByTestId('piano-ruler')
    .getByText('2', { exact: true })
    .boundingBox())!;
  await page.mouse.click(label.x + 2, label.y + 8);
  expect((await stats(page)).seconds).toBe(2);
});
