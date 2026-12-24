import { expect, project, start, stats, test } from './app.ts';

test('synth presets: choose, hear it, see that a knob changed it, undo', async ({ page }) => {
  await start(page, 'One-shot');
  await page.getByRole('radio', { name: 'Devices' }).click();
  const synth = async () => (await project(page)).devices[0]!.params;
  const before = await synth();
  const menu = page.getByRole('button', { name: 'Synth preset', exact: true });
  await expect(menu).toHaveText('Default');
  await menu.click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/presets.png` });
  await page.getByRole('option', { name: 'Laser' }).click();
  await expect(menu).toHaveText('Laser');
  expect((await synth()).pitchAmount).toBe(40);
  await expect.poll(async () => (await stats(page)).voices).toBeGreaterThan(0);

  await page.getByRole('slider', { name: 'Synth Cutoff knob' }).press('ArrowDown');
  await expect(menu).toHaveText('Custom');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(menu).toHaveText('Laser');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(menu).toHaveText('Default');
  expect(await synth()).toEqual(before);
});
