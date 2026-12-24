import { addNote, expect, project, start, test } from './app.ts';

test('keys: copy, cut and paste of notes and clips, and B for the pencil', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await addNote(page, 0.01);
  const lead = async () => (await project(page)).clips.filter((c) => c.trackId === 'lead');
  await page.keyboard.press('ControlOrMeta+c');
  const ruler = page.getByTestId('piano-ruler').getByText('2', { exact: true });
  const at = (await ruler.boundingBox())!;
  await page.mouse.click(at.x + 2, at.y + 8);
  await page.keyboard.press('ControlOrMeta+v');
  expect((await lead())[0]!.notes.map((n) => n.start)).toEqual([0, 3840]);
  await page.keyboard.press('ControlOrMeta+x');
  expect((await lead())[0]!.notes).toHaveLength(1);

  // no note selected: the clip
  await page.getByTestId('clip-lead-1').click();
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  const clips = await lead();
  expect(clips).toHaveLength(2);
  expect(clips[1]!.notes).toHaveLength(1);

  await page.keyboard.press('b');
  const pencil = page.getByRole('button', { name: 'Draw notes with one click (B)' });
  await expect(pencil).toHaveAttribute('aria-pressed', 'true');

  // in a text field the keys belong to the text
  const { revision } = await project(page);
  await page.getByRole('textbox', { name: 'Clip name' }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await page.keyboard.type('b');
  expect((await project(page)).revision).toBe(revision);
  await expect(pencil).toHaveAttribute('aria-pressed', 'true');
});
