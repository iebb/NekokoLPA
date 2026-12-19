/// <reference types="jest" />
import {Alert} from 'react-native';
import {makeLoading} from '../loading';

jest.mock('react-native', () => ({Alert: {alert: jest.fn()}}));
jest.mock('@/i18n', () => ({t: (key: string) => key}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => {
  jest.useRealTimers();
});

it.each(['success', 'reject', 'throw'])('dismisses the loader on %s', async outcome => {
  const setLoading = jest.fn();
  makeLoading(setLoading, () => {
    if (outcome === 'throw') throw new Error('disconnected');
    if (outcome === 'reject') return Promise.reject(new Error('reset'));
    return Promise.resolve();
  });
  expect(setLoading.mock.calls).toEqual([[true]]);
  await jest.runAllTimersAsync();
  expect(setLoading.mock.calls).toEqual([[true], [false]]);
  expect(Alert.alert).toHaveBeenCalledTimes(outcome === 'success' ? 0 : 1);
});
