import { expect, project, start, test } from './app.ts';

test('a delay follows the tempo while Sync is on', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await page
    .getByRole('tab', { name: 'Devices' })
    .or(page.getByRole('button', { name: 'Devices', exact: true }))
    .or(page.getByRole('radio', { name: 'Devices' }))
    .first()
    .click();
  await page.getByRole('button', { name: 'Add device' }).click();
  await page.getByRole('menuitem', { name: 'Delay', exact: true }).click();
  const delay = page.getByRole('region', { name: 'Delay' });
  await delay
    .getByRole('combobox', { name: 'Sync' })
    .or(delay.getByRole('button', { name: 'Sync' }))
    .first()
    .click();
  await page.getByRole('option', { name: '1/8D', exact: true }).click();
  await expect(delay.locator('[data-param=time] output')).toHaveText('375.0 ms');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tempo-sync.png` });
  const params = async () => (await project(page)).devices.find((d) => d.type === 'delay')!.params;
  // the free time is kept for when it is switched off
  expect(await params()).toMatchObject({ sync: '1/8D', time: 0.25 });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(delay.locator('[data-param=time] output')).toHaveCount(0);
  expect(await params()).toMatchObject({ sync: 'off' });
});
