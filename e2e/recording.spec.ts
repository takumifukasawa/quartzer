import type { Page } from '@playwright/test';
import { expect, project, start, stats, test } from './app.ts';

const shots = process.env.SHOTS;
const leadNotes = async (page: Page) =>
  (await project(page)).clips.filter((c) => c.trackId === 'lead').flatMap((c) => c.notes);
const beat = async (page: Page) => (await stats(page)).seconds * 2;
const hold = async (page: Page, key: string, ms = 120) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

test('record with the letter keys: hear, keep, quantize, undo', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  // off: letters are not notes
  await page.keyboard.press('a');
  expect((await stats(page)).voices).toBe(0);
  await page.keyboard.press('m');
  await page.keyboard.down('a');
  await expect.poll(async () => (await stats(page)).voices).toBe(1);
  // held on, until the key is up
  await page.waitForTimeout(500);
  expect((await stats(page)).voices).toBe(1);
  await page.keyboard.up('a');
  await expect.poll(async () => (await stats(page)).voices).toBe(0);
  expect(await leadNotes(page)).toHaveLength(0);

  await page.getByRole('button', { name: 'Count in one bar before recording' }).click();
  await page.keyboard.press('r');
  await expect(page.getByTestId('record')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => beat(page)).toBeGreaterThan(0.6);
  await hold(page, 'd');
  const after = await beat(page);
  await hold(page, 'g');
  if (shots) await page.screenshot({ path: `${shots}/recording.png` });
  await page.keyboard.press('r');
  await expect(page.getByTestId('record')).toHaveAttribute('aria-pressed', 'false');
  const notes = await leadNotes(page);
  expect(notes.map((n) => n.pitch)).toEqual([64, 67]);
  expect(notes[0]!.start / 960).toBeGreaterThan(0.5);
  expect(notes[0]!.start / 960).toBeLessThan(after);
  expect(notes[1]!.start / 960).toBeGreaterThan(after - 0.1);
  await expect(page.locator('.note[data-selected]')).toHaveCount(2);

  await page.keyboard.press('q');
  expect((await leadNotes(page)).every((n) => n.start % 240 === 0)).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await leadNotes(page)).toEqual(notes);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await leadNotes(page)).toHaveLength(0);
});

test('a count-in comes first, and Space ends a recording and keeps it', async ({ page }) => {
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await page.keyboard.press('m');
  await page.getByTestId('record').click();
  await page.waitForTimeout(700);
  expect((await stats(page)).seconds).toBe(0);
  // played while it counts: heard, not kept
  await hold(page, 'a');
  await expect.poll(() => beat(page)).toBeGreaterThan(0.2);
  await hold(page, 'k');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('record')).toHaveAttribute('aria-pressed', 'false');
  expect((await leadNotes(page)).map((n) => n.pitch)).toEqual([72]);
});

test('a MIDI keyboard plays the selected track; unplugging lets go', async ({ page }) => {
  await page.addInitScript(() => {
    const input = { id: 'k1', name: 'Test Keys', state: 'connected', onmidimessage: null };
    const access = { inputs: new Map([['k1', input]]), onstatechange: null };
    Object.assign(window, { midiInput: input, midiAccess: access });
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access });
  });
  const send = (...data: number[]) =>
    page.evaluate((d) => {
      const { midiInput } = window as unknown as {
        midiInput: { onmidimessage: (e: object) => void };
      };
      midiInput.onmidimessage({ data: new Uint8Array(d), timeStamp: performance.now() });
    }, data);
  const voices = async () => (await stats(page)).voices;
  await start(page, 'Loop');
  await page.getByTestId('clip-lead-1').click();
  await page.getByRole('button', { name: 'Connect MIDI keyboards' }).click();
  await expect(page.getByRole('button', { name: 'MIDI: Test Keys' })).toBeVisible();
  await send(0x90, 60, 90);
  await send(0x90, 64, 90);
  await expect.poll(voices).toBe(2);
  await send(0x80, 60, 0);
  await expect.poll(voices).toBe(1);
  await page.evaluate(() => {
    const { midiInput, midiAccess } = window as unknown as {
      midiInput: { state: string };
      midiAccess: { onstatechange: () => void };
    };
    midiInput.state = 'disconnected';
    midiAccess.onstatechange();
  });
  await expect.poll(voices).toBe(0);
});

test('the top bar fits a small window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page, 'Loop');
  const box = (await page.getByRole('button', { name: 'Export' }).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
});
