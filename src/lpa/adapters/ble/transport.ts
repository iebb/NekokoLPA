import {Platform} from 'react-native';
import {ConnectionPriority, Device as Peripheral, Subscription} from 'react-native-ble-plx';
import {base64ToBytes, bytesToBase64} from '@/shared/utils/base64';
import {Exchange, Kind, ReplyTimeout} from './readers';

const nus = {
  service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  tx: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  rx: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
};
const ty = {
  service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  tx: '49535343-8841-43f4-a8d4-ecbe34729bb3',
  rx: '49535343-1e4d-4bd9-ba61-23c647249616',
};
const foesim = {service: '4553', tx: '494d', rx: '4553'};
export const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// One subscription per physical connection. Re-subscribing between APDUs can
// lose the writer's initial challenge and replay a previous notification.
export class Transport {
  private monitor?: Subscription;
  private disconnected?: Subscription;
  private pending?: {receive: (part: Uint8Array) => void; fail: (reason: Error) => void};
  private readonly ids;
  private withoutResponse = false;
  private closed = false;
  private challenge?: Uint8Array;

  constructor(private device: Peripheral, private kind: Kind, private lost: () => void) {
    this.ids = kind === 'foesim' ? foesim : kind === 'ty' ? ty : nus;
  }
  get idle() {
    return !this.closed && !this.pending;
  }

  get mtu() {
    return Math.max(23, this.device.mtu || 23);
  }

  async start() {
    if (!(await this.device.isConnected())) {
      this.device = await this.device.connect(
        Platform.OS === 'android' ? {requestMTU: 247, timeout: 12000} : {timeout: 12000},
      );
    }
    this.disconnected = this.device.onDisconnected(() => this.stop());
    this.device = await this.device.discoverAllServicesAndCharacteristics();
    if (Platform.OS === 'android') {
      await this.device.requestConnectionPriority(ConnectionPriority.High).catch(() => {});
    }
    const {service, rx, tx} = this.ids;
    const chars = await this.device.characteristicsForService(service);
    const write = chars.find(
      c =>
        c.uuid.toLowerCase() === tx ||
        c.uuid.toLowerCase() === '0000' + tx + '-0000-1000-8000-00805f9b34fb',
    );
    if (!write || !(write.isWritableWithResponse || write.isWritableWithoutResponse))
      throw new Error('Bluetooth writer not found');
    this.withoutResponse =
      !write.isWritableWithResponse || (this.kind === 'foesim' && write.isWritableWithoutResponse);
    if (this.closed) throw new Error('Bluetooth disconnected');
    this.monitor = this.device.monitorCharacteristicForService(service, rx, (error, c) => {
      if (this.closed) return;
      if (error) {
        this.stop();
        return;
      }
      if (!c?.value) return;
      try {
        const part = base64ToBytes(c.value);
        if (this.pending) this.pending.receive(part);
        else if (part[0] === 0xe0 && part.length >= 17) this.challenge = part;
      } catch {
        this.pending?.fail(new Error('Invalid Bluetooth response'));
      }
    });
    // ble-plx registers the CCCD asynchronously.
    await delay(150);
  }

  exchange: Exchange = (frames, decode, timeout = 30000) =>
    new Promise((resolve, reject) => {
      if (this.closed || this.pending)
        return reject(new Error('Bluetooth reader disconnected or busy'));
      let written = false;
      let reply: Uint8Array | undefined;
      const finish = (error?: Error) => {
        if (this.pending !== request) return;
        clearTimeout(timer);
        this.pending = undefined;
        if (error) reject(error);
        else resolve(reply!);
      };
      const request = {
        receive: (part: Uint8Array) => {
          if (reply) return;
          reply = decode(part);
          if (written && reply) finish();
        },
        fail: finish,
      };
      const timer = setTimeout(
        () => finish(new ReplyTimeout('Bluetooth reader did not answer')),
        timeout,
      );
      this.pending = request;
      void (async () => {
        const {service, tx} = this.ids;
        if (!frames.length && this.challenge) {
          request.receive(this.challenge);
          this.challenge = undefined;
        }
        const size = Math.min(this.mtu - 3, this.kind === 'foesim' ? 240 : 180);
        for (const frame of frames) {
          for (let offset = 0; offset < frame.length; offset += size) {
            if (this.pending !== request) return;
            if (reply) throw new Error('Early Bluetooth response');
            const value = bytesToBase64(frame.subarray(offset, offset + size));
            if (this.withoutResponse) {
              await this.device.writeCharacteristicWithoutResponseForService(service, tx, value);
              await delay(15);
            } else {
              await this.device.writeCharacteristicWithResponseForService(service, tx, value);
            }
          }
        }
        written = true;
        if (reply) finish();
      })().catch(finish);
    });

  private stop() {
    if (this.closed) return;
    this.closed = true;
    this.pending?.fail(new Error('Bluetooth disconnected'));
    this.monitor?.remove();
    this.disconnected?.remove();
    this.lost();
  }

  async close() {
    this.stop();
    await this.device.cancelConnection().catch(() => {});
  }
}
