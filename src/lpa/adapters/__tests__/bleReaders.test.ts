/// <reference types="jest" />
import {createCipheriv, createHmac} from 'node:crypto';
import {bytesToHex as hex, hexToBytes as bytes, concatBytes} from '@/lpa/core/bytes';
import {claimFoesim, decoder, frame, identify, tyAuth} from '../ble/readers';
import {answerChallenge, writerDecoder, writerFrames} from '../ble/nble';
import {Linklan, nonceFor, parseFields} from '../ble/linklan';

it.each([
  ['9eSIM123456', 'nble'],
  ['9eSIMab12c3', 'nble'],
  ['GlocalMe123ABC', 'nble'],
  ['9eSIM12345678', 'ty'],
  ['TES-BT-00000184', 'ty'],
  ['SCT-BT-AA123456', 'ty'],
  ['xesim12345a', 'xesim'],
  ['eSIM-BLE-12345678', 'foesim'],
  ['eSIM-BLER-12345678', 'foesim'],
  ['BLE-eSIM-12345678', 'linklan'],
  ['eSIM_Writer42', 'simlink'],
  ['BeeSIM-red', 'bee'],
  ['ESTKme RED', 'red2'],
  ['ESTKme-RED', 'red'],
  ['ESTKme_RED', 'red'],
  ['9eSIM1234567', undefined],
  ['9eSIMabcdefff', undefined],
  ['Xesim12345Z', undefined],
  ['Phone', undefined],
])('dispatches %s', (name, kind) => expect(identify({name})?.kind).toBe(kind));

it('prefers the advertised UID over a cached six-digit name', () => {
  expect(identify({name: '9eSIM123456', localName: ' 9eSIM49535343 '})).toEqual({
    name: '9eSIM49535343',
    kind: 'ty',
  });
  expect(hex(tyAuth('9eSIM49535343'))).toBe('FF605A0106333230343336');
  expect(hex(tyAuth('TES-BT-00000184'))).toBe('FF605A0106383538353034');
  expect(tyAuth('9eSIM49535343')).toEqual(tyAuth('SCT-BT-49535343'));
});

it('reassembles partial headers, ignores FOESIM status and retains the full APDU', () => {
  const data = new Uint8Array(256).fill(0x8c);
  const read = decoder(4);
  expect(read(bytes('02000004'))).toBeUndefined();
  expect(read(bytes('0001'))).toBeUndefined();
  expect(read(data)).toEqual(data);
  expect(hex(frame(data, 4).slice(0, 3))).toBe('040001');
  const ty = decoder();
  expect(ty(bytes('01'))).toBeUndefined();
  expect(ty(frame(data).slice(1))).toEqual(data);
  expect(() => decoder(4)(bytes('04FFFF'))).toThrow();
});

it('claims a FOESIM reader before any APDU', async () => {
  const sent: string[] = [];
  await claimFoesim(async ([out], read) => {
    sent.push(hex(out));
    return read(bytes('020000'))!;
  }, 'abcdef');
  expect(sent).toEqual(['02080002056553494D2D48', '020600616263646566']);
});

it('answers the two-key 3DES challenge with counter carry and no padding', () => {
  const key = Buffer.from('56654321'.repeat(3) + '00000000' + '56654321'.repeat(2), 'hex');
  const encrypt = (plain: Uint8Array) => {
    const cipher = createCipheriv('des-ede3', key, null).setAutoPadding(false);
    return Uint8Array.of(224, ...cipher.update(plain), ...cipher.final());
  };
  const challenge = encrypt(bytes('01020304050607FF090A0B0C0D0E0F10'));
  expect(answerChallenge('9eSIM123456', '', challenge)).toEqual(
    encrypt(bytes('01020304050607000A0A0B0C0D0E0F10')),
  );
});

it('filters stale replies, checks sequence and rejects bad writer checksums', () => {
  const data = new Uint8Array(260).fill(7);
  const frames = writerFrames(255, data, 23);
  expect(frames.every(f => f.length <= 20)).toBe(true);
  const read = writerDecoder(255);
  for (const part of writerFrames(254, data, 23)) expect(read(part)).toBeUndefined();
  expect(frames.map(read).pop()).toEqual(data);
  expect(() => writerDecoder(255)(frames[1])).toThrow(/sequence/);
  expect(() => writerDecoder(255)(bytes('20FF90000000'))).toThrow(/checksum/);
});

it('handles carry in a Linklan nonce and rejects truncated protobuf fields', () => {
  expect(hex(nonceFor(bytes('0012FFFF'), 258))).toBe('00130101');
  expect(() => parseFields(bytes('1202FF'))).toThrow();
  expect(() => parseFields(bytes('0880'))).toThrow();
});

// Simulated LPAd peer using Node's crypto implementation independently of the app.
it('authenticates a Linklan reader, probes SCARD and retrieves a fragmented reply', async () => {
  const random = bytes('00112233445566778899AABBCCDDEEFF');
  const client = random.slice().reverse();
  const aad = bytes('1234');
  const base = new Uint8Array(12);
  const hmac = (key: Uint8Array | string, data: Uint8Array | string) =>
    createHmac('sha256', key).update(data).digest();
  const mac = hmac(
    hmac('123456', 'SecurePbChannel'),
    Buffer.concat([Buffer.from('SecurePbChannel'), random, client]),
  );
  const replies = ['1A030A0102', '220508A0021000', '220508C2011004', '220908A00210001A02ABCD'];
  let turn = 0;
  const peer = new Linklan(
    async ([request], decode) => {
      const step = turn++;
      let response: Uint8Array;
      if (step === 0) {
        expect(hex(request)).toBe('0006080012020801');
        response = concatBytes(bytes('1A1412120A10'), random);
      } else if (step === 1) {
        const expected = hmac(mac.subarray(0, 16), Buffer.concat([client, Buffer.alloc(32)]));
        expect(hex(request.slice(-32))).toBe(hex(expected));
        response = concatBytes(bytes('1A141A120A0C'), base, bytes('12021234'));
      } else {
        const counter = step - 1;
        const inner = parseFields(parseFields(request.slice(2)).required(2));
        expect(inner.number(1)).toBe(counter);
        const nonce = nonceFor(base, counter);
        const encrypt = (data: Uint8Array) => {
          const c = createCipheriv('aes-128-ccm', mac.subarray(16), nonce, {authTagLength: 4});
          c.setAAD(aad, {plaintextLength: data.length});
          return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
        };
        if (counter === 1) expect(hex(inner.required(2))).toBe(hex(encrypt(bytes('080012020801'))));
        const body = encrypt(bytes(counter === 1 ? '0801' : replies[counter - 2]));
        response = Uint8Array.of(18, body.length, ...body);
      }
      return decode(frame(response))!;
    },
    () => client,
  );
  await peer.authenticate('123456');
  await peer.open(['A0000005591010FFFFFFFF8900000100']);
  expect(hex(await peer.transmit(bytes('80E2910003BF3E00')))).toBe('ABCD9000');
  expect(turn).toBe(7);
});
