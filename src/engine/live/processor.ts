/** The audio thread: runs the engine and reports its state about 60 times a second. */
import { createEngine } from '../core/engine.ts';
import { createReceiver } from './sample-link.ts';
import { type FromEngine, PROCESSOR, type ToEngine } from './messages.ts';

declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

class EngineProcessor extends AudioWorkletProcessor {
  readonly #engine = createEngine(sampleRate);
  readonly #withSounds = createReceiver();
  #untilStatus = 0;
  #id = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<ToEngine>) => {
      switch (data.type) {
        case 'plan':
          return this.#engine.setPlan(this.#withSounds(data.plan));
        case 'play':
          this.#id = data.id;
          return this.#engine.play(data.options);
        case 'range':
          return this.#engine.setRange(data.range);
        case 'stop':
          this.#id = data.id;
          return this.#engine.stop();
        case 'click':
          return this.#engine.setClick(data.on);
        case 'noteOn':
          return this.#engine.noteOn(data.trackId, data.pitch, data.velocity);
        case 'noteOff':
          return this.#engine.noteOff(data.trackId, data.pitch);
        case 'preview':
          return this.#engine.preview(data.trackId, data.pitch, data.velocity, data.seconds);
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const left = outputs[0]?.[0];
    const right = outputs[0]?.[1];
    if (!left || !right) return true;
    this.#engine.process(left, right, 0, left.length);
    this.#untilStatus -= left.length;
    if (this.#untilStatus <= 0) {
      this.#untilStatus = sampleRate / 60;
      const status: FromEngine = {
        ...this.#engine.status(),
        at: currentTime + left.length / sampleRate,
        id: this.#id,
      };
      this.port.postMessage(status);
    }
    return true;
  }
}

registerProcessor(PROCESSOR, EngineProcessor);
