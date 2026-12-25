/** Hands what comes in from the microphone to the page, in pieces of 128 frames. */
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

class CaptureProcessor extends AudioWorkletProcessor {
  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    if (channels?.[0]) this.port.postMessage(channels.slice(0, 2).map((c) => c.slice()));
    return true;
  }
}
registerProcessor('quartzer-capture', CaptureProcessor);
