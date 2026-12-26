import {concatBytes, hexToBytes, Utf8} from '@/lpa/core/bytes';

export const tianyuName = /^(?:[A-Z0-9]+-BT-([0-9A-F]{8})|9eSIM([0-9]{8}))$/i;

const readers = [
  ['ty', tianyuName],
  ['xesim', /^xesim[0-9a-f]{6}$/i],
  ['foesim', /-BLER?-/i],
  ['linklan', /BLE-eSIM/i],
  ['nble', /^(?:9eSIM[0-9a-f]{6}|.*glocal.*)$/i],
  ['red2', /estkme\s+red/i],
  ['red', /estkme[-_]?red/i],
  ['simlink', /^esim_writer/i],
  ['bee', /^beesim/i],
] as const;

export type Kind = (typeof readers)[number][0];
export type Reader = {kind: Kind; name: string};

// iOS can cache an old name across a rename. Prefer the current advertisement,
// and always use the same name for the scan list, dispatch and authentication.
export function identify(device: {
  name?: string | null;
  localName?: string | null;
}): Reader | undefined {
  for (const value of [device.localName, device.name]) {
    const name = value?.trim();
    if (!name) continue;
    const match = readers.find(([, pattern]) => pattern.test(name));
    if (match) return {kind: match[0], name};
  }
}

export type Decoder = (chunk: Uint8Array) => Uint8Array | undefined;
export type Exchange = (
  frames: Uint8Array[],
  decode: Decoder,
  timeout?: number,
) => Promise<Uint8Array>;

// Tianyu and Linklan use a big-endian length. FOESIM uses a command byte
// and a little-endian length, and can send unsolicited status frames.
export function frame(payload: Uint8Array, cmd?: number): Uint8Array {
  const n = payload.length;
  if (n > 0xffff) throw new Error('BLE frame too large');
  const header = cmd == null ? Uint8Array.of(n >> 8, n) : Uint8Array.of(cmd, n, n >> 8);
  return concatBytes(header, payload);
}

export function decoder(cmd?: number): Decoder {
  const start = cmd == null ? 2 : 3;
  let buf = new Uint8Array(0);
  return chunk => {
    buf = new Uint8Array(concatBytes(buf, chunk));
    while (buf.length >= start) {
      const n = cmd == null ? buf[0] * 256 + buf[1] : buf[1] + buf[2] * 256;
      if (cmd != null && n > 8192) throw new Error('Invalid FOESIM frame');
      if (buf.length < n + start) break;
      const matches = cmd == null || buf[0] === cmd;
      const payload = buf.slice(start, start + n);
      buf = buf.slice(start + n);
      if (matches) return payload;
    }
    return undefined;
  };
}

export function tyAuth(name: string): Uint8Array {
  const match = tianyuName.exec(name);
  if (!match) throw new Error('Missing Tianyu reader ID');
  const uid = hexToBytes(match[1] ?? match[2]);
  const sum = uid.reduce((a, b) => a + b, 0) & 255;
  const xor = uid.reduce((a, b) => a ^ b, 0);
  const digit = (n: number) => 48 + (n <= 9 ? n : n - 6);
  const pin = [sum, xor, (sum + xor) & 255].flatMap(b => [digit(b >> 4), digit(b & 15)]);
  return Uint8Array.of(0xff, 0x60, 0x5a, 1, 6, ...pin);
}

export class ReplyTimeout extends Error {}

export async function claimFoesim(exchange: Exchange, installId: string) {
  let answered = false;
  const claim = async (payload: Uint8Array) => {
    try {
      const reply = await exchange([frame(payload, 2)], decoder(2), 5000);
      answered = true;
      return reply;
    } catch (err) {
      if (!(err instanceof ReplyTimeout)) throw err;
      return undefined;
    }
  };
  // Older 7eSIM firmware speaks one of two single-claim variants.
  if (await claim(Uint8Array.of(2, 5, ...Utf8.encode('eSIM-H')))) {
    if ((await claim(Utf8.encode(installId)))?.length === 0) return;
  }
  if ((await claim(Utf8.encode('HFHPT7')))?.length === 0) return;
  await claim(Uint8Array.of(2, 4, ...Utf8.encode('eSIM'), 0, 0));
  // Some firmware omits the empty ACK. Opening the logical channel confirms it.
  if (!answered) throw new ReplyTimeout('FOESIM reader did not answer');
}
