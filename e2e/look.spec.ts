/** Screenshots for looking at the app, not a comparison: SHOTS=<folder> npx playwright test look */
import { addNote, start, test } from './app.ts';

const dir = process.env.SHOTS;
test.skip(!dir, 'set SHOTS to a folder');

for (const [width, height] of [
  [1440, 900],
  [1280, 800],
] as const)
  test(`look ${width}`, async ({ page }) => {
    const shot = (name: string) => page.screenshot({ path: `${dir}/${width}-${name}.png` });
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.getByRole('dialog').waitFor();
    await shot('0-start');
    await start(page, 'One-shot');
    await addNote(page, 0.01);
    await page.getByRole('radio', { name: 'Devices' }).click();
    for (const p of ['Decay', 'Noise', 'Cutoff'])
      await page.getByRole('button', { name: `Vary ${p} in the candidates` }).click();
    await page.getByTestId('candidate-3').locator('small', { hasText: 'dB' }).waitFor();
    await shot('1-sfx');
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: 'New…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Loop' }).click();
    await page.getByRole('button', { name: 'Add pattern' }).click();
    await page.getByRole('button', { name: 'Add humanize' }).click();
    await page.getByTestId('play').click();
    await page.waitForTimeout(700);
    await shot('2-loop');
    await page.getByRole('radio', { name: 'Mixer' }).click();
    await page.waitForTimeout(200);
    await shot('3-mixer');
    await page.getByRole('radio', { name: 'Automation' }).click();
    const curve = (await page.getByTestId('curve').boundingBox())!;
    await page.mouse.dblclick(curve.x + 100, curve.y + 80);
    await page.mouse.dblclick(curve.x + 600, curve.y + 30);
    await shot('4-automation');
    await page.getByRole('button', { name: 'Export' }).click();
    await page.getByRole('button', { name: 'Render' }).click();
    await page.getByTestId('results').waitFor();
    await shot('5-export');
  });
