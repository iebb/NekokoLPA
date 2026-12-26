/// <reference types="jest" />
import {setupDevices} from '../deviceManager';
import {Adapters} from '../adapters/registry';
import {CCIDPlugin} from '../bridge/nativeModules';

jest.mock('react-native', () => ({Platform: {OS: 'ios'}}));
jest.mock('react-native-ble-plx', () => ({ConnectionPriority: {High: 1}}));
jest.mock('@/shared/storage', () => ({preferences: {}}));
jest.mock('@/shared/utils/aid', () => ({getAIDList: () => 'A0000005591010FFFFFFFF8900000100'}));
jest.mock('@/lpa/bridge/nativeModules', () => ({
  CCIDPlugin: {
    listReaders: jest.fn(),
    connect: jest.fn(),
    transceive: jest.fn(),
    disconnect: jest.fn(),
  },
}));
jest.mock('@/lpa/bridge/runtime', () => ({
  setupDevice: async () => async (command: string) =>
    command === 'get_profiles' ? [] : {eidValue: 'card'},
}));

const reader = 'USB Reader';
const slot = 'ccid:' + reader;
const dispatch = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  delete Adapters[slot];
  jest.mocked(CCIDPlugin.listReaders).mockResolvedValue([reader]);
  jest
    .mocked(CCIDPlugin.transceive)
    .mockImplementation(async (_, apdu) => (apdu === '0070000001' ? '019000' : '9000'));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('discovers a USB slot that appears just after launch', async () => {
  jest.mocked(CCIDPlugin.listReaders).mockResolvedValueOnce([]);
  const discovery = setupDevices(dispatch);
  await jest.runAllTimersAsync();
  await discovery;
  expect(CCIDPlugin.listReaders).toHaveBeenCalledTimes(2);
  expect(Adapters[slot].connected).toBe(true);
});

it('opens the same slot on refresh after an earlier USB transfer failed', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(CCIDPlugin.transceive).mockRejectedValueOnce(new Error('USB reader transfer failed'));
  await setupDevices(dispatch);
  expect(CCIDPlugin.disconnect).toHaveBeenCalledWith(reader);
  expect(Adapters[slot].device.available).toBe(false);
  await setupDevices(dispatch);
  expect(CCIDPlugin.connect).toHaveBeenCalledTimes(2);
  expect(Adapters[slot].device.available).toBe(true);
  expect(Adapters[slot].eid).toBe('card');
});
