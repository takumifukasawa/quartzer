import { expect, type Page, test as base } from '@playwright/test';
import type { Project } from '../src/project/schema.ts';
import type { QuartzerWindow } from '../src/editor/main.tsx';

/** a page that fails its test when the app logs an error */
export const test = base.extend({
  page: async ({ page }, run) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await run(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

export const start = async (page: Page, template: 'One-shot' | 'Loop' | 'Empty') => {
  await page.goto('/');
  await page.getByRole('dialog').getByRole('button', { name: template }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
export const project = (page: Page): Promise<Project> =>
  page.evaluate(() => (window as unknown as QuartzerWindow).quartzer.project());
export const stats = (page: Page) =>
  page.evaluate(() => {
    const { quartzer } = window as unknown as QuartzerWindow;
    return { ...quartzer.stats(), ...quartzer.now() };
  });

/** adds a note at a share of the visible roll, by double-click */
export const addNote = async (page: Page, x: number, y = 0.4) => {
  const roll = page.locator('.piano-scroll');
  const box = (await roll.boundingBox())!;
  await page.mouse.dblclick(box.x + 60 + (box.width - 80) * x, box.y + (box.height - 60) * y);
};
export const typeInto = async (page: Page, testId: string, value: string) => {
  await page.getByTestId(testId).getByRole('spinbutton').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
};
export type Wav = { channels: number; rate: number; bits: number; frames: number; peak: number };
export function readWav(b: Uint8Array): Wav {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  expect(new TextDecoder().decode(b.slice(0, 4))).toBe('RIFF');
  expect(v.getUint32(40, true)).toBe(b.length - 44);
  let peak = 0;
  for (let i = 44; i < b.length; i += 2) peak = Math.max(peak, Math.abs(v.getInt16(i, true)));
  return {
    channels: v.getUint16(22, true),
    rate: v.getUint32(24, true),
    bits: v.getUint16(34, true),
    frames: (b.length - 44) / 4,
    peak: peak / 32767,
  };
}
