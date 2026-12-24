import type { RenderRequest } from '../render.ts';
import type { RenderedFile, RenderJob, RenderReply } from './render.worker.ts';

export type { RenderedFile };
export type Renderer = (request: RenderRequest) => Promise<RenderedFile[]>;

type Waiting = { resolve: (files: RenderedFile[]) => void; reject: (e: Error) => void };

/** Renders in a worker, one request after the other. */
export function createRenderer(): Renderer {
  let worker: Worker | null = null;
  let nextId = 0;
  const waiting = new Map<number, Waiting>();
  const failAll = (message: string) => {
    for (const w of waiting.values()) w.reject(new Error(message));
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  const open = () => {
    const made = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    made.onmessage = ({ data }: MessageEvent<RenderReply>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if ('files' in data) w?.resolve(data.files);
      else w?.reject(new Error(data.error));
    };
    made.onerror = (e) => failAll(e.message || 'Rendering failed');
    return made;
  };
  return (request) =>
    new Promise((resolve, reject) => {
      worker ??= open();
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, request } satisfies RenderJob);
    });
}
