/** Base64 for the sounds in a project; this layer has neither the browser's nor Node's. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VALUES = new Uint8Array(256);
for (let i = 0; i < 64; i++) VALUES[LETTERS.charCodeAt(i)] = i;

export const base64Length = (bytes: number): number => Math.ceil(bytes / 3) * 4;
export const isBase64 = (text: string): boolean =>
  text.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(text);

export function toBase64(bytes: Uint8Array): string {
  const at = (i: number) => bytes[i] ?? 0;
  const parts: string[] = [];
  let part = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (at(i) << 16) | (at(i + 1) << 8) | at(i + 2);
    part += LETTERS.charAt(v >> 18) + LETTERS.charAt((v >> 12) & 63);
    part += i + 1 < bytes.length ? LETTERS.charAt((v >> 6) & 63) : '=';
    part += i + 2 < bytes.length ? LETTERS.charAt(v & 63) : '=';
    if (part.length > 8192) {
      parts.push(part);
      part = '';
    }
  }
  return parts.join('') + part;
}

/** Exactly `length` bytes; what the text does not have is zero. */
export function fromBase64(text: string, length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  const value = (i: number) => VALUES[text.charCodeAt(i) & 255] as number;
  for (let i = 0, at = 0; at < length; i += 4) {
    const v = (value(i) << 18) | (value(i + 1) << 12) | (value(i + 2) << 6) | value(i + 3);
    out[at++] = v >> 16;
    if (at < length) out[at++] = v >> 8;
    if (at < length) out[at++] = v;
  }
  return out;
}
