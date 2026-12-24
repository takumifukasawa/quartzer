import { addNote, expect, project, start, stats, test } from './app.ts';

const dir = process.env.SHOTS;

test('effects: add one, add a chain, hear it, undo the chain at once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'One-shot');
  await addNote(page, 0.01);
  await page.getByRole('radio', { name: 'Devices' }).click();
  const types = async () => (await project(page)).devices.map((d) => d.type);

  await page.getByRole('button', { name: 'Add device', exact: true }).click();
  if (dir) await page.screenshot({ path: `${dir}/fx-menu.png` });
  await page.getByRole('menuitem', { name: 'EQ', exact: true }).click();
  await page.getByRole('slider', { name: 'EQ Low knob' }).press('ArrowUp');
  expect(await types()).toEqual(['synth', 'eq']);
  expect((await project(page)).devices[1]!.params.lowGain).toBeGreaterThan(0);

  // the menu works without the mouse
  await page.getByRole('button', { name: 'Add device', exact: true }).click();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'EQ', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add chain', exact: true }).click();
  if (dir) await page.screenshot({ path: `${dir}/fx-chains.png` });
  await page.getByRole('menuitem', { name: 'Radio' }).click();
  expect(await types()).toEqual([
    'synth',
    'eq',
    'filter',
    'compressor',
    'shaper',
    'crusher',
    'filter',
  ]);
  await page.getByTestId('play').click();
  await expect.poll(async () => (await stats(page)).started).toBeGreaterThan(0);
  await page.getByTestId('undo').click();
  expect(await types()).toEqual(['synth', 'eq']);
});

test('look at every effect', async ({ page }) => {
  test.skip(!dir, 'set SHOTS to a folder');
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page, 'One-shot');
  await page.getByRole('radio', { name: 'Devices' }).click();
  await page.getByRole('button', { name: 'Remove Synth' }).click();
  await page.getByRole('button', { name: 'Add device', exact: true }).click();
  const names = await page.getByRole('menuitem').allTextContents();
  await page.keyboard.press('Escape');
  for (const [i, name] of names.filter((n) => n !== 'Synth').entries()) {
    await page.getByRole('button', { name: 'Add device', exact: true }).click();
    await page.getByRole('menuitem', { name, exact: true }).click();
    if (i % 6 === 5 || i === names.length - 2) {
      await page.locator('.devices').screenshot({ path: `${dir}/fx-${Math.floor(i / 6)}.png` });
      for (let k = 0; k <= i % 6; k++) await page.getByTestId('undo').click();
    }
  }
});
