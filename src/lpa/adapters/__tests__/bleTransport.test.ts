/// <reference types="jest" />
import type {Device} from 'react-native-ble-plx';
import {bytesToHex, hexToBytes} from '@/lpa/core/bytes';
import {base64ToBytes, bytesToBase64} from '@/shared/utils/base64';
import {ReaderDevice} from '../ble/ReaderDevice';
import {decoder, frame, ReplyTimeout} from '../ble/readers';
import {Transport} from '../ble/transport';

jest.mock('react-native', () => ({Platform: {OS: 'android'}}));
jest.mock('react-native-ble-plx', () => ({ConnectionPriority: {High: 1}}));
jest.mock('@/shared/storage', () => ({preferences: {}}));
jest.mock('@/shared/utils/aid', () => ({getAIDList: () => 'A0000005591010FFFFFFFF8900000100'}));

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

function peripheral() {
  let drop: () => void;
  let notify: (error: null, value: {value: string}) => void;
  const remove = jest.fn();
  const commands: string[] = [];
  let read = decoder();
  const lengths: number[] = [];
  const device = {
    id: 'reader',
    mtu: 23,
    isConnected: async () => false,
    connect: async () => device,
    onDisconnected: (fn: typeof drop) => {
      drop = fn;
      return {remove};
    },
    discoverAllServicesAndCharacteristics: async () => device,
    requestConnectionPriority: async () => {},
    characteristicsForService: async () => [
      {uuid: '49535343-8841-43f4-a8d4-ecbe34729bb3', isWritableWithResponse: true},
    ],
    monitorCharacteristicForService: jest.fn((_s: string, _c: string, fn: typeof notify) => {
      notify = fn;
      return {remove};
    }),
    writeCharacteristicWithResponseForService: async (_s: string, _c: string, value: string) => {
      const part = base64ToBytes(value);
      lengths.push(part.length);
      const command = read(part);
      if (!command) return;
      read = decoder();
      const hex = bytesToHex(command);
      commands.push(hex);
      if (hex === 'FEED') return;
      const response = frame(hexToBytes(hex === '0070000001' ? '029000' : '9000'));
      // Notifications can arrive before the write promise settles.
      for (const chunk of [response.slice(0, 1), response.slice(1)]) {
        notify(null, {value: bytesToBase64(chunk)});
      }
    },
    cancelConnection: jest.fn(async () => {}),
  };
  return {device: device as unknown as Device, commands, lengths, remove, drop: () => drop()};
}

it('authenticates, opens and releases a Tianyu channel with one subscription at minimum MTU', async () => {
  const {device, commands, lengths, remove} = peripheral();
  const reader = new ReaderDevice(device, {kind: 'ty', name: '9eSIM49535343'});
  const ready = reader.connect();
  await jest.advanceTimersByTimeAsync(151);
  expect(await ready).toBe(true);
  expect(reader.channel).toBe('2');
  expect(commands).toEqual([
    'FF605A0106333230343336',
    '80AA00000AA9088100820101830107',
    '0070000001',
    '02A4040010A0000005591010FFFFFFFF8900000100',
  ]);
  expect(Math.max(...lengths)).toBe(20);
  await reader.disconnect();
  expect(commands.slice(-1)).toEqual(['0070800200']);
  expect(device.monitorCharacteristicForService).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledTimes(2);
  expect(device.cancelConnection).toHaveBeenCalledTimes(1);
  expect(reader.available).toBe(false);
});

it('fails an in-flight APDU on disconnect and never writes a second time', async () => {
  const {device, commands, drop} = peripheral();
  const lost = jest.fn();
  const transport = new Transport(device, 'ty', lost);
  const ready = transport.start();
  await jest.advanceTimersByTimeAsync(151);
  await ready;
  const waiting = transport.exchange([frame(hexToBytes('FEED'))], decoder());
  await expect(transport.exchange([frame(hexToBytes('ABCD'))], decoder())).rejects.toThrow(/busy/);
  drop();
  await expect(waiting).rejects.toThrow(/disconnected/);
  expect(commands).toEqual(['FEED']);
  expect(lost).toHaveBeenCalledTimes(1);
});

it('bounds the wait for a missing reply', async () => {
  const {device} = peripheral();
  const transport = new Transport(device, 'ty', jest.fn());
  const ready = transport.start();
  await jest.advanceTimersByTimeAsync(151);
  await ready;
  const check = expect(
    transport.exchange([frame(hexToBytes('FEED'))], decoder(), 100),
  ).rejects.toBeInstanceOf(ReplyTimeout);
  await jest.advanceTimersByTimeAsync(101);
  await check;
  await transport.close();
});
