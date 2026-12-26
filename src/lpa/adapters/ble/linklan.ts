import {AES_CCM} from 'asmcrypto.js/dist_es8/aes/ccm';
import {HmacSha256} from 'asmcrypto.js/dist_es8/hmac/hmac-sha256';
import {bytesToHex, concatBytes, hexToBytes, Utf8} from '@/lpa/core/bytes';
import {decoder, Exchange, frame} from './readers';

// Linklan/Linksfield bridges SCARD over the LPAd protobuf channel. The bridge
// owns MANAGE CHANNEL and CLA channel encoding, unlike transparent readers.
const bytes = Uint8Array.of.bind(Uint8Array);
const empty = new Uint8Array(0);
function varint(n: number) {
  const out: number[] = [];
  while (n >= 128) {
    out.push(128 | (n & 127));
    n >>>= 7;
  }
  return Uint8Array.of(...out, n);
}
function integer(id: number, value: number, always = false) {
  return !value && !always ? empty : concatBytes(bytes(id << 3), varint(value));
}
function field(id: number, data: Uint8Array) {
  return data.length ? concatBytes(bytes((id << 3) | 2), varint(data.length), data) : empty;
}
function envelope(cmd: number, data: Uint8Array) {
  return concatBytes(integer(1, cmd, true), field(2, data));
}

function readInt(data: Uint8Array, pos: {i: number}) {
  let n = 0;
  for (let shift = 0; shift <= 28 && pos.i < data.length; shift += 7) {
    const b = data[pos.i++];
    n += (b & 127) * 2 ** shift;
    if (!(b & 128)) return n;
  }
  throw new Error('Invalid Linklan integer');
}

export function parseFields(data: Uint8Array) {
  const pos = {i: 0};
  const fields = new Map<number, number | Uint8Array>();
  while (pos.i < data.length) {
    const key = readInt(data, pos),
      id = key >>> 3,
      wire = key & 7;
    if (!id) throw new Error('Invalid Linklan field');
    if (wire === 0) {
      fields.set(id, readInt(data, pos));
    } else {
      const n = wire === 2 ? readInt(data, pos) : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (n < 0 || n > data.length - pos.i) throw new Error('Invalid Linklan payload');
      fields.set(id, data.slice(pos.i, pos.i + n));
      pos.i += n;
    }
  }
  const blob = (id: number) => {
    const v = fields.get(id);
    return typeof v === 'number' ? undefined : v;
  };
  return {
    blob,
    required(id: number) {
      const v = blob(id);
      if (!v) throw new Error('Missing Linklan response field');
      return v;
    },
    number(id: number) {
      const v = fields.get(id);
      return typeof v === 'number' ? v : 0;
    },
  };
}

function hmac(key: Uint8Array, data: Uint8Array) {
  return new HmacSha256(key).process(data).finish().result!;
}
function proof(mac: Uint8Array, value: Uint8Array) {
  return hmac(mac.slice(0, 16), concatBytes(value, new Uint8Array(32)));
}
export function nonceFor(base: Uint8Array, counter: number) {
  const nonce = base.slice();
  let carry = counter;
  for (let i = nonce.length - 1; i >= 0 && carry; i--) {
    const n = nonce[i] + (carry & 255);
    nonce[i] = n;
    carry = (carry >>> 8) + (n >>> 8);
  }
  return nonce;
}
function unzigzag(n: number) {
  return (n >>> 1) ^ -(n & 1);
}

export class Linklan {
  private session?: {key: Uint8Array; base: Uint8Array; aad: Uint8Array; counter: number};
  private channel = 0;
  constructor(private exchange: Exchange, private random: () => Uint8Array) {}

  private async send(data: Uint8Array) {
    return parseFields(await this.exchange([frame(data)], decoder(), 60000));
  }

  async authenticate(password: string) {
    if (!/^\d{6}$/.test(password)) throw new Error('Enter the six-digit Bluetooth password');
    const info = bytes(8, 1);
    const challenge = await this.send(envelope(0, info));
    const auth = parseFields(challenge.blob(3) ?? challenge.required(5)).required(2);
    const device = parseFields(auth).required(1);
    const client = this.random();
    if (device.length !== 16 || client.length !== 16) throw new Error('Invalid Linklan challenge');
    const label = Utf8.encode('SecurePbChannel');
    const psk = hmac(Utf8.encode(password), label);
    const mac = hmac(psk, concatBytes(label, device, client));
    const request = field(3, field(2, concatBytes(field(1, client), field(2, proof(mac, client)))));
    const reply = await this.send(envelope(3, request));
    const protocol = reply.blob(3) ?? reply.blob(5);
    if (!protocol) throw new Error('Check the Bluetooth reader password');
    const config = parseFields(parseFields(protocol).required(3));
    const base = config.required(1),
      aad = config.required(2),
      check = config.blob(3);
    if (base.length !== 12) throw new Error('Invalid Linklan session');
    if (check) {
      const expected = proof(mac, concatBytes(base, aad));
      let diff = check.length ^ expected.length;
      expected.forEach((b, i) => {
        diff |= b ^ check[i];
      });
      if (diff) throw new Error('Check the Bluetooth reader password');
    }
    this.session = {key: mac.slice(16), base, aad, counter: 0};
    // The device-info request that issued the challenge is still outstanding.
    await this.request(0, info);
  }

  private async request(cmd: number, data: Uint8Array) {
    const s = this.session;
    if (!s) throw new Error('Linklan session closed');
    const counter = ++s.counter;
    const nonce = nonceFor(s.base, counter);
    const encrypted = AES_CCM.encrypt(envelope(cmd, data), s.key, nonce, s.aad, 4);
    const reply = await this.send(
      envelope(3, concatBytes(integer(1, counter), field(2, encrypted))),
    );
    const ciphertext = reply.blob(2) ?? reply.required(4);
    // Authenticate the reply before accepting a new channel or card data.
    return AES_CCM.decrypt(ciphertext, s.key, nonce, s.aad, 4);
  }

  async open(aids: string[]) {
    for (const aid of aids) {
      const fields = parseFields(
        await this.request(
          2,
          concatBytes(integer(1, 1), field(2, field(1, Utf8.encode(aid.toUpperCase())))),
        ),
      );
      if (fields.number(2) !== 0) continue;
      const packed = parseFields(fields.required(3)).required(1);
      const raw = readInt(packed, {i: 0});
      // Firmware revisions disagree about zigzag in the packed channel field.
      // Probe with a read, never use a profile mutation to discover the channel.
      for (const candidate of new Set([unzigzag(raw), raw])) {
        if (candidate < 1 || candidate > 19) continue;
        this.channel = candidate;
        const probe = await this.transmit(hexToBytes('80E2910006BF3E035C015A'));
        if (![0x68, 0x6d, 0x6e].includes(probe[probe.length - 2])) return;
      }
      await this.close();
    }
    throw new Error('No supported Linklan channel');
  }

  async close() {
    if (this.channel) await this.request(2, concatBytes(integer(1, 2), integer(3, this.channel)));
    this.channel = 0;
  }

  private async apdu(channel: number, cmd: Uint8Array) {
    const [, ins, p1, p2, p3] = cmd;
    const body = cmd.subarray(5);
    const parts = [channel, ins === 0xc0 ? 0 : 0x80, ins, p1, p2, p3].map((v, i) =>
      integer(i + 1, v << 1),
    );
    const payload = concatBytes(...parts, field(7, Utf8.encode(bytesToHex(body))));
    const rsp = parseFields(await this.request(2, concatBytes(integer(1, 3), field(4, payload))));
    if (!rsp.blob(4) && rsp.number(2) !== 0) return {sw1: 0x68, sw2: 0x81, body: empty};
    const result = parseFields(rsp.required(4));
    return {
      sw1: unzigzag(result.number(1)) & 255,
      sw2: unzigzag(result.number(2)) & 255,
      body: result.blob(3) ?? empty,
    };
  }

  async transmit(cmd: Uint8Array) {
    if (!this.channel || cmd.length < 5 || (cmd.length > 5 && cmd.length !== cmd[4] + 5))
      throw new Error('Invalid SCARD command');
    let r = await this.apdu(this.channel, cmd);
    const chunks = [r.body];
    const candidates = Array.from(new Set([this.channel, 1, 0]));
    let target = 0;
    // GET RESPONSE is a separate SCARD command. Some firmware serves it only
    // on the basic channel. Keep any data from the initial STORE DATA reply.
    for (let steps = 0; r.sw1 === 0x61 || r.sw1 === 0x6c; steps++) {
      if (steps >= 2048) throw new Error('Too many Linklan continuations');
      const get = bytes(0, 0xc0, 0, 0, r.sw2);
      r = await this.apdu(candidates[target], get);
      while ([0x68, 0x6d, 0x6e].includes(r.sw1) && target + 1 < candidates.length) {
        r = await this.apdu(candidates[++target], get);
      }
      if (r.sw1 !== 0x6c) chunks.push(r.body);
    }
    if (r.sw1 === 0x91) this.channel = 0;
    return concatBytes(...chunks, r.sw1 === 0x91 ? bytes(0x90, 0) : bytes(r.sw1, r.sw2));
  }
}
