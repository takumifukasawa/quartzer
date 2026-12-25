import { expect, project, start, test } from './app.ts';

// a pretended microphone that beeps once a second
test.use({
  launchOptions: {
    args: [
      '--mute-audio',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
});
const open = 'Record from microphone…';

test('microphone: record, listen, add as a track', async ({ page }) => {
  await start(page, 'Empty');
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: open }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(dialog.getByRole('timer')).toContainText(/^[12]\.\d s/, { timeout: 8000 });
  await dialog.getByRole('button', { name: 'Stop' }).click();
  await dialog.getByRole('button', { name: 'Play' }).click();
  await dialog.getByLabel('Name of the recording').fill('Beep');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/microphone.png` });
  await dialog.getByRole('button', { name: 'Add as a track' }).click();
  const p = await project(page);
  expect(p.tracks.map((t) => t.name)).toEqual(['Beep']);
  expect(p.samples[0]!.frames / p.samples[0]!.rate).toBeGreaterThan(0.05);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await project(page)).samples).toHaveLength(0);
});

test('microphone: a refusal is explained, and closing lets go of it', async ({ page }) => {
  await start(page, 'Empty');
  await page.evaluate(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let first = true;
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (first) {
        first = false;
        throw new DOMException('no', 'NotAllowedError');
      }
      const stream = await real(c);
      Object.assign(window, { stream });
      return stream;
    };
  });
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: open }).click();
  const dialog = page.getByRole('dialog');
  const record = dialog.getByRole('button', { name: 'Record', exact: true });
  await record.click();
  await expect(dialog.getByRole('alert')).toContainText('The microphone was refused');
  await record.click();
  await expect(dialog.getByRole('timer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { stream: MediaStream }).stream.getTracks()[0]!.readyState,
      ),
    )
    .toBe('ended');
});
