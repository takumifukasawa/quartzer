import type { EngineStatus, PlayOptions, PlayRange } from '../core/engine.ts';
import type { Plan } from '../core/plan.ts';

export const PROCESSOR = 'quartzer-engine';

export type ToEngine =
  | { type: 'plan'; plan: Plan }
  | { type: 'play'; id: number; options: PlayOptions }
  | { type: 'range'; range: PlayRange }
  | { type: 'stop'; id: number }
  | { type: 'click'; on: boolean }
  | { type: 'noteOn'; trackId: string; pitch: number; velocity: number }
  | { type: 'noteOff'; trackId: string; pitch: number }
  | { type: 'preview'; trackId: string; pitch: number; velocity: number; seconds: number };

/** `at` is the context time of the status; `id` the last play or stop it has seen */
export type FromEngine = EngineStatus & { at: number; id: number };
