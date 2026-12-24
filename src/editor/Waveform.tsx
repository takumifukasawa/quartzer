import { useEffect, useRef } from 'react';

/** The rendered samples: highest and lowest value per pixel. `fill` scales the peak to the height. */
export function Waveform({
  data,
  height = 32,
  fill,
}: {
  data: Float32Array | null;
  height?: number;
  fill?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const width = canvas.clientWidth;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    if (!data?.length) return;
    let peak = 0;
    if (fill) for (const x of data) peak = Math.max(peak, Math.abs(x));
    const scale = peak > 0.0001 ? 1 / peak : 1;
    ctx.fillStyle = getComputedStyle(canvas).color;
    for (let x = 0; x < width; x++) {
      let low = 0;
      let high = 0;
      const to = Math.min(data.length, Math.ceil(((x + 1) * data.length) / width));
      for (let i = Math.floor((x * data.length) / width); i < to; i++) {
        low = Math.min(low, data[i] as number);
        high = Math.max(high, data[i] as number);
      }
      low = Math.max(-1, low * scale);
      high = Math.min(1, high * scale);
      ctx.fillRect(x, ((1 - high) * height) / 2, 1, Math.max(1, ((high - low) * height) / 2));
    }
  }, [data, height, fill]);
  return <canvas ref={ref} className="waveform" style={{ height }} aria-hidden="true" />;
}
