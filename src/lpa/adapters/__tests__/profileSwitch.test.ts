/// <reference types="jest" />
import {Adapter, Device} from '../Adapter';
import {Adapters} from '../registry';

jest.mock('@/lpa/bridge/runtime', () => ({setupDevice: jest.fn()}));

const active = [{iccid: 'A', profileState: 1}];
const inactive = [{iccid: 'A', profileState: 0}];
const dispatch = jest.fn();
const execute = jest.fn();
let adapter: Adapter;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  delete Adapters.SIM2;
  adapter = new Adapter({deviceId: 'SIM2', type: 'omapi'} as Device, dispatch);
  adapter._execute = execute;
});
afterEach(() => {
  jest.useRealTimers();
});

it('verifies a switch after a lost response, an offline SIM and a stale read', async () => {
  execute
    .mockRejectedValueOnce(new Error('channel closed'))
    .mockRejectedValueOnce(new Error('reset'))
    .mockResolvedValueOnce(inactive)
    .mockResolvedValueOnce(active);
  const result = adapter.enableProfileByIccId('A');
  await expect(adapter.getProfiles()).rejects.toThrow('busy');
  await jest.runAllTimersAsync();
  await expect(result).resolves.toEqual({result: 0});
  expect(execute.mock.calls).toEqual([
    ['enable_profile', ['A', '1']],
    ['get_profiles', []],
    ['get_profiles', []],
    ['get_profiles', []],
  ]);
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(dispatch.mock.calls[0][0].payload).toEqual([{profiles: active}, 'SIM2']);
  expect(adapter.isLocked).toBe(false);
});

it('confirms disable only for the requested profile', async () => {
  execute
    .mockResolvedValueOnce({result: 0})
    .mockResolvedValueOnce([{iccid: 'B', profileState: 0}])
    .mockResolvedValueOnce(inactive);
  const result = adapter.disableProfileByIccId('A');
  await jest.runAllTimersAsync();
  await expect(result).resolves.toEqual({result: 0});
  expect(execute).toHaveBeenNthCalledWith(1, 'disable_profile', ['A', '1']);
  expect(adapter.profiles).toEqual(inactive);
});

it('stops polling without inventing a success or resending the write', async () => {
  execute.mockResolvedValueOnce({result: 0}).mockResolvedValue(inactive);
  const result = expect(adapter.enableProfileByIccId('A')).rejects.toThrow('did not change');
  await jest.runAllTimersAsync();
  await result;
  expect(execute).toHaveBeenCalledTimes(7);
  expect(adapter.profiles).toEqual(inactive);
  expect(adapter.isLocked).toBe(false);
});

it('times out a stalled native read without allowing a concurrent write or a late state change', async () => {
  let finish!: (value: unknown) => void;
  execute.mockResolvedValueOnce({result: 0}).mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  const result = expect(adapter.enableProfileByIccId('A')).rejects.toThrow('in time');
  await jest.advanceTimersByTimeAsync(30000);
  await result;
  await expect(adapter.disableProfileByIccId('A')).rejects.toThrow('busy');
  finish(active);
  await jest.runAllTimersAsync();
  expect(dispatch).not.toHaveBeenCalled();
  expect(adapter.isLocked).toBe(false);
});

it('keeps the refresh flag off for external readers', async () => {
  adapter.device.type = 'ccid';
  execute.mockResolvedValueOnce({result: 0}).mockResolvedValueOnce(active);
  await adapter.enableProfileByIccId('A');
  expect(execute).toHaveBeenCalledWith('enable_profile', ['A', '0']);
  expect(jest.getTimerCount()).toBe(0);
});
