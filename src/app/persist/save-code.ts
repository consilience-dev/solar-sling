import { hashString } from '@/core';
import { isRecord } from './shape';
import { parseJson } from './slots';

/**
 * A save as one line of text: prefix, checksum, then deflated JSON in URL-safe base64.
 * `SLING1.k3j9x2.eJyr...`
 */

const TUNING = {
  prefix: 'SLING1',
  /** Longest code accepted, and the most characters it may unpack to. */
  maxCodeChars: 300_000,
  maxJsonBytes: 1_000_000,
  /** Bytes turned into characters per call. Browsers limit the number of arguments. */
  chunkBytes: 8192,
};

export async function encodeSaveCode(slots: Record<string, unknown>): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(slots));
  const packed = await pump(json, new CompressionStream('deflate-raw'), Number.POSITIVE_INFINITY);
  const body = toBase64Url(packed);
  return [TUNING.prefix, checksum(body), body].join('.');
}

/** Null when the text is not a complete, undamaged save code. */
export async function decodeSaveCode(text: string): Promise<Record<string, unknown> | null> {
  // Mail programs and chats like to wrap long lines.
  const code = text.replace(/\s+/g, '');
  if (code.length > TUNING.maxCodeChars) return null;
  const [prefix, sum, body, ...rest] = code.split('.');
  if (prefix !== TUNING.prefix || !body || rest.length > 0 || sum !== checksum(body)) return null;
  try {
    const unpack = new DecompressionStream('deflate-raw');
    const json = await pump(fromBase64Url(body), unpack, TUNING.maxJsonBytes);
    const slots = parseJson(new TextDecoder().decode(json));
    return isRecord(slots) ? slots : null;
  } catch {
    return null;
  }
}

const checksum = (body: string): string => hashString(body).toString(36);

async function pump(
  bytes: Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream,
  maxBytes: number,
): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('save code: too large');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += TUNING.chunkBytes)
    binary += String.fromCharCode(...bytes.subarray(i, i + TUNING.chunkBytes));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
