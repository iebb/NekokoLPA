import {bytesToHex, concatBytes, hexToBytes, Utf8} from '@/lpa/core/bytes';
import type {Decoder, Exchange} from './readers';

// DES-EDE is required by the writer's E0 challenge, with no block padding.
const {EDE} = require('des.js') as {
  EDE: {
    create(options: {key: Uint8Array; type: string; padding: false}): {
      final(input: Uint8Array): number[];
    };
  };
};

function passwordHex(value: string) {
  if (/^[0-9a-f]{6}$/i.test(value.trim())) return value.trim();
  let crc = 0xb704ce;
  for (const b of Utf8.encode(value)) {
    crc ^= b << 16;
    for (let i = 0; i < 8; i++) {
      crc <<= 1;
      if (crc & 0x1000000) crc ^= 0x1864cfb;
    }
  }
  return crc.toString(16).padStart(6, '0');
}

export function answerChallenge(name: string, password: string, challenge: Uint8Array) {
  if (!/[a-f0-9]{2}$/i.test(name) || challenge.length < 17 || challenge[0] !== 0xe0) {
    throw new Error('Invalid Bluetooth writer challenge or name');
  }
  const fallback = name.slice(-6).toUpperCase().split('').reverse().join('');
  const seed = name.slice(-2) + passwordHex(password || fallback);
  const key16 = hexToBytes(seed.repeat(3) + '00000000');
  const key = concatBytes(key16, key16.slice(0, 8));
  function crypt(type: 'encrypt' | 'decrypt', data: Uint8Array) {
    return Uint8Array.from(EDE.create({type, key, padding: false}).final(data));
  }
  const nonce = crypt('decrypt', challenge.slice(1, 17));
  // The 16-bit little-endian challenge counter straddles the DES blocks.
  nonce[7]++;
  if (nonce[7] === 0) nonce[8]++;
  return Uint8Array.of(0xe0, ...crypt('encrypt', nonce));
}

function checksum(bytes: Uint8Array) {
  return bytes.reduce((sum, b) => (sum + b) & 65535, 0);
}

export function writerFrames(counter: number, apdu: Uint8Array, mtu: number) {
  const data = concatBytes(Uint8Array.of(counter), apdu);
  const sum = checksum(data);
  const body = concatBytes(data, Uint8Array.of(sum >> 8, sum));
  const size = Math.min(101, Math.max(20, mtu - 3)) - 1;
  const frames: Uint8Array[] = [];
  for (let i = 0; i < body.length; i += size) {
    const header = (frames.length & 31) | (i + size >= body.length ? 32 : 0);
    frames.push(Uint8Array.of(header, ...body.subarray(i, i + size)));
  }
  return frames;
}

export function writerDecoder(counter: number): Decoder {
  let seq = 0;
  let stale = false;
  const data: number[] = [];
  return chunk => {
    if (chunk[0] === 0xe0) return;
    if (chunk.length < 2 || (chunk[0] & 31) !== seq)
      throw new Error('Invalid writer packet sequence');
    if (!data.length && !stale) stale = chunk[1] !== counter;
    seq = (seq + 1) & 31;
    if (!stale) data.push(...chunk.subarray(1));
    if (data.length > 65535) throw new Error('Writer reply too long');
    if (!(chunk[0] & 32)) return;
    if (stale) {
      stale = false;
      seq = 0;
      return;
    }
    const raw = Uint8Array.from(data.slice(0, -2));
    if (raw.length < 3 || checksum(raw) !== data[data.length - 2] * 256 + data[data.length - 1]) {
      throw new Error('Invalid writer reply checksum or length');
    }
    return raw.slice(1);
  };
}

export class Writer {
  private counter = 0;
  constructor(private exchange: Exchange, private mtu: number) {}

  async authenticate(name: string, password: string) {
    const challenge = await this.exchange(
      [],
      b => (b[0] === 0xe0 && b.length >= 17 ? b : undefined),
      10000,
    );
    const answer = answerChallenge(name, password, challenge);
    const ack = await this.exchange(
      [answer],
      b => (b[0] === 0xe0 && b.length === 3 ? b : undefined),
      10000,
    );
    if (bytesToHex(ack) !== 'E09000') throw new Error('Check the Bluetooth reader password');
  }

  async send(apdu: Uint8Array) {
    const id = this.counter;
    this.counter = (id + 1) & 255;
    return this.exchange(writerFrames(id, apdu, this.mtu), writerDecoder(id));
  }
}
