import { expect, project, start, test } from './app.ts';

test('a sound of one’s own: save, use in another project, delete', async ({ page }) => {
  await start(page, 'One-shot');
  await page.getByRole('radio', { name: 'Devices' }).click();
  await page.getByRole('slider', { name: 'Synth Cutoff knob' }).press('ArrowDown');
  const { cutoff } = (await project(page)).devices[0]!.params;
  const menu = page.getByRole('button', { name: 'Synth preset', exact: true });
  await expect(menu).toHaveText('Custom');
  await menu.click();
  await page.getByRole('option', { name: 'Save or delete…' }).click();
  await page.getByLabel('Name of the sound').fill('My buzz');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/my-sounds.png` });
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(menu).toHaveText('My buzz');

  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'New…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Loop' }).click();
  await page.getByRole('radio', { name: 'Devices' }).click();
  await expect(menu).toHaveText('Default');
  // also after the page was loaded again
  await expect(page.locator('.save-status')).toContainText('Saved');
  await page.reload();
  await page.getByRole('radio', { name: 'Devices' }).click();
  await menu.click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/my-menu.png` });
  await page.getByRole('option', { name: 'My buzz' }).click();
  await expect(menu).toHaveText('My buzz');
  expect((await project(page)).devices[0]!.params.cutoff).toBe(cutoff);

  await menu.click();
  await page.getByRole('option', { name: 'Save or delete…' }).click();
  await page.getByRole('button', { name: 'Delete My buzz' }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveText('Custom');
});
