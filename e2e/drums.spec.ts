import { expect, project, start, stats, test } from './app.ts';

test('drums: names on the keys, pads with their own knobs, kits, a track of their own', async ({
  page,
}) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-drums-1').click();
  const kick = page.getByRole('button', { name: 'Kick, C2' });
  await expect(kick).toHaveText('Kick');
  await expect(kick).toBeInViewport();
  const key = (await kick.boundingBox())!;
  await page.mouse.dblclick(key.x + 120, key.y + 6);
  const notes = async () =>
    (await project(page)).clips.find((c) => c.id === 'drums-1')!.notes.map((n) => n.pitch);
  expect(await notes()).toEqual([36]);

  await page.getByRole('radio', { name: 'Devices' }).click();
  const kit = async () => (await project(page)).devices.find((d) => d.id === 'drums-kit')!.params;
  await page.getByRole('button', { name: 'Snare D2' }).click();
  await page.getByRole('slider', { name: 'Drums Snare tune knob' }).press('ArrowUp');
  expect((await kit()).snareTune).toBeGreaterThan(0);
  expect((await kit()).kickTune).toBe(0);
  await page.getByRole('button', { name: 'Drum kit' }).click();
  await page.getByRole('option', { name: '909' }).click();
  expect(await kit()).toMatchObject({ kit: '909', kickTune: 0 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/drums-kit.png` });
  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).started).toBeGreaterThan(0);
  await page.keyboard.press('Space');

  await page.getByRole('button', { name: 'Add drums' }).click();
  let p = await project(page);
  expect(p.devices.at(-1)!.type).toBe('drums');
  // a synth in its place, and back with one undo
  await page.getByRole('button', { name: 'Add device' }).click();
  await page.getByRole('menuitem', { name: 'Synth' }).click();
  p = await project(page);
  expect(p.devices.filter((d) => d.trackId === p.tracks.at(-1)!.id).map((d) => d.type)).toEqual([
    'synth',
  ]);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await project(page)).devices.at(-1)!.type).toBe('drums');
});
