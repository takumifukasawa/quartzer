/** zero crossings to each side */
export const KERNEL_HALF = 8;
/** entries from one zero crossing to the next */
export const KERNEL_STEPS = 512;

/** A windowed sinc: how much a sample counts by its distance. Read between two entries. */
export const KERNEL = new Float32Array(KERNEL_HALF * KERNEL_STEPS + 2);
for (let i = 0; i < KERNEL_HALF * KERNEL_STEPS; i++) {
  const x = i / KERNEL_STEPS;
  const w = 0.42 + 0.5 * Math.cos((Math.PI * x) / KERNEL_HALF);
  const window = w + 0.08 * Math.cos((2 * Math.PI * x) / KERNEL_HALF);
  KERNEL[i] = i === 0 ? 1 : (Math.sin(Math.PI * x) / (Math.PI * x)) * window;
}
