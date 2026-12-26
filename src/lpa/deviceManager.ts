import {Dispatch} from '@reduxjs/toolkit';
import {Platform} from 'react-native';

import type {Device as Peripheral} from 'react-native-ble-plx';
import {identify} from './adapters/ble/readers';
import {ReaderDevice} from './adapters/ble/ReaderDevice';
import {Adapter, Device} from '@/lpa/adapters/Adapter';
import {Adapters, ConnectedBluetoothDevices} from '@/lpa/adapters/registry';
import {CcidDevice} from '@/lpa/adapters/CcidDevice';
import {OmapiDevice} from '@/lpa/adapters/OmapiDevice';
import {EstkMeRed} from '@/lpa/adapters/EstkMeRedDevice';
import {EstkMeRed2} from '@/lpa/adapters/EstkMeRed2Device';
import {BeeSimDevice} from '@/lpa/adapters/BeeSimDevice';
import {SimLinkDevice} from '@/lpa/adapters/SimLinkDevice';
import {CCIDPlugin, OMAPIBridge} from '@/lpa/bridge/nativeModules';
import {setInternalDevices, setTargetDevice} from '@/store/slices';
import {getAIDList} from '@/shared/utils/aid';

/** Shape of one entry in OMAPIBridge.listDevices' JSON payload. */
interface OmapiSlot {
  name: string;
  available: string;
  slotAvailable?: string;
  description?: string;
  signatures?: string;
}

export function isSupportedBleName(name: string | null | undefined): boolean {
  return !!identify({name});
}

function bluetoothDevice(device: Peripheral): Device | undefined {
  const reader = identify(device);
  if (!reader) return;
  switch (reader.kind) {
    case 'red2':
      return new EstkMeRed2(device);
    case 'red':
      return new EstkMeRed(device);
    case 'simlink':
      return new SimLinkDevice(device);
    case 'bee':
      return new BeeSimDevice(device);
    default:
      return new ReaderDevice(device, reader);
  }
}

async function discoverOmapiDevices(): Promise<Device[]> {
  if (Platform.OS !== 'android') {
    return [];
  }
  const slots: OmapiSlot[] = JSON.parse(await OMAPIBridge.listDevices(getAIDList()));
  return slots.map(slot => {
    const device = new OmapiDevice(slot.name, slot.available === 'true');
    if (slot.available !== 'true') {
      device.slotAvailable = slot.slotAvailable === 'true';
      device.description = slot.description ?? '';
      device.signatures = slot.signatures ?? '';
    }
    return device;
  });
}

async function discoverCcidDevices(): Promise<Device[]> {
  try {
    // CryptoTokenKit may still be enumerating the USB slots on cold launch.
    let readers: string[] = (await CCIDPlugin.listReaders()) ?? [];
    if (Platform.OS === 'ios' && !readers.length && !ConnectedBluetoothDevices.length) {
      await new Promise<void>(resolve => setTimeout(resolve, 800));
      readers = (await CCIDPlugin.listReaders()) ?? [];
    }
    return readers.map(
      reader =>
        new CcidDevice(reader, Platform.OS === 'ios' || readers.length > 1 ? reader : 'USB'),
    );
  } catch (error) {
    console.error('[LPA] Failed to list CCID readers', error);
    return [];
  }
}

function discoverBluetoothDevices(): Device[] {
  const devices: Device[] = [];
  for (const bleDevice of ConnectedBluetoothDevices) {
    const device = bluetoothDevice(bleDevice);
    if (device) devices.push(device);
  }
  return devices;
}

/**
 * Enumerates every reachable eUICC carrier, reconciles the adapter registry
 * against it, and publishes the resulting device ids to Redux.
 *
 * @param targetDevice device id the UI should switch to once it appears.
 */
export async function setupDevices(
  dispatch: Dispatch,
  targetDevice: string | null = null,
): Promise<void> {
  const devices: Device[] = [
    ...(await discoverOmapiDevices()),
    ...(await discoverCcidDevices()),
    ...discoverBluetoothDevices(),
  ];

  const liveIds = new Set(devices.map(d => d.deviceId));

  // Drop adapters whose device has gone away.
  for (const deviceId of Object.keys(Adapters)) {
    if (!liveIds.has(deviceId)) {
      try {
        await Adapters[deviceId].device.disconnect();
      } catch {
        // The device is already gone; nothing to clean up.
      }
      delete Adapters[deviceId];
    }
  }

  for (const device of devices) {
    const existing = Adapters[device.deviceId];
    if (existing?.isLocked) continue;
    if (existing?.device instanceof ReaderDevice) {
      // A rescan must not retry a rejected reader password.
      if (existing.device.available && !existing.connected) {
        try {
          await existing.initialize();
        } catch {
          existing.device.description = 'Unable to read the eUICC';
          await existing.disconnect();
        }
      }
      continue;
    }
    if (existing && device.type !== 'ccid' && device.type !== 'omapi') {
      await existing.device.refresh();
      continue;
    }

    // A slot can appear before its card is ready, or keep the same name
    // after unplugging. A rescan must actually open it again.
    const adapter = existing ?? new Adapter(device, dispatch);
    if (existing) {
      await existing.disconnect();
      existing.device = device;
    }
    try {
      await adapter.initialize();
    } catch (error) {
      if (device.type !== 'ccid' && device.type !== 'omapi' && !(device instanceof ReaderDevice))
        throw error;
      if (device instanceof ReaderDevice) device.description = 'Unable to read the eUICC';
      // One unavailable card must not hide the other readers.
      await adapter.disconnect();
      device.available = false;
    }
  }

  dispatch(setInternalDevices(devices.map(d => d.deviceId)));
  if (targetDevice) {
    dispatch(setTargetDevice(targetDevice));
  }
}
