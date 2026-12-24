/** The audio and render threads are loaded differently by the development server: play and render there. */
import { addNote, expect, start, stats, test } from './app.ts';

test('the development server plays and renders', async ({ page }) => {
  await start(page, 'One-shot');
  await addNote(page, 0.01);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await stats(page)).started).toBe(1);
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Render' }).click();
  await expect(page.getByTestId('results')).toContainText('peak -');
});
