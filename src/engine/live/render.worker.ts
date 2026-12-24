/** Export off the page's thread, with the same engine as playback. */
import { type Analysis, analyze } from '../analyze.ts';
import { render, type RenderRequest } from '../render.ts';

export type RenderedFile = {
  trackId: string | null;
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
  sampleRate: number;
  analysis: Analysis;
};
export type RenderJob = { id: number; request: RenderRequest };
export type RenderReply = { id: number } & ({ files: RenderedFile[] } | { error: string });

const post = (reply: RenderReply, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(reply, transfer);

self.onmessage = ({ data: { id, request } }: MessageEvent<RenderJob>) => {
  try {
    const files = render(request).map((f): RenderedFile => ({
      trackId: f.trackId,
      left: f.left as Float32Array<ArrayBuffer>,
      right: f.right as Float32Array<ArrayBuffer>,
      sampleRate: request.sampleRate,
      analysis: analyze(f.left, f.right, request.sampleRate),
    }));
    post(
      { id, files },
      files.flatMap((f) => [f.left.buffer, f.right.buffer]),
    );
  } catch (e) {
    post({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
