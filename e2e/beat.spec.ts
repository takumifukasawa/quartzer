import { expect, project, start, stats, test } from './app.ts';

test('beat: add to drums, choose a style, keep a deletion over a new seed, bake', async ({
  page,
}) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await expect(page.getByRole('button', { name: 'Add pattern' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add beat' })).toHaveCount(0);

  await page.getByTestId('clip-drums-1').click();
  await expect(page.getByRole('button', { name: 'Add pattern' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add beat' }).click();
  await expect(page.locator('[data-note="beat-0-kick"]')).toBeVisible();
  await page.getByRole('button', { name: 'Beat style', exact: true }).click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/beat-menu.png` });
  await page.getByRole('option', { name: 'Boom bap' }).click();
  const rule = async () => (await project(page)).generators[0]!;
  expect(await rule()).toMatchObject({ type: 'beat', style: 'boom bap', swing: 0.32 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/beat.png` });

  await page.locator('[data-note="beat-0-kick"]').click();
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-note="beat-0-kick"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'New beat seed' }).click();
  await expect(page.locator('[data-note="beat-0-kick"]')).toHaveCount(0);
  await expect(page.locator('[data-note="beat-8-snare"]')).toHaveCount(1);

  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).started).toBeGreaterThan(2);
  await page.keyboard.press('Space');

  const shown = await page.locator('.note').count();
  await page.getByRole('button', { name: 'Bake', exact: true }).click();
  const p = await project(page);
  expect(p.generators).toHaveLength(0);
  expect(p.clips.find((c) => c.id === 'drums-1')!.notes).toHaveLength(shown);
});
