import type {Device as Peripheral} from 'react-native-ble-plx';
import type {Device} from '../Adapter';
import {
  APDU_OPEN_CHANNEL,
  APDU_TERMINAL_CAPABILITIES,
  NO_AID_FOUND,
  openedChannel,
  releaseChannel,
  selectSupportedAid,
} from '../apdu';
import {bytesToHex, hexToBytes} from '@/lpa/core/bytes';
import {preferences} from '@/shared/storage';
import {getAIDList} from '@/shared/utils/aid';
import {claimFoesim, decoder, frame, Reader, tyAuth} from './readers';
import {Linklan} from './linklan';
import {Writer} from './nble';
import {delay, Transport} from './transport';

const credentials = new WeakMap<Peripheral, string>();
export function setReaderPassword(device: Peripheral, value: string) {
  if (value) credentials.set(device, value);
  else credentials.delete(device);
}

function installId() {
  const key = 'ble.foesim.installId';
  const id = preferences.getString(key);
  if (id) return id;
  const value = bytesToHex(crypto.getRandomValues(new Uint8Array(3))).toLowerCase();
  preferences.set(key, value);
  return value;
}

export class ReaderDevice implements Device {
  type = 'ble';
  channel = '0';
  available = false;
  explicitConnectionRequired = false;
  description = '';
  readonly deviceName: string;
  readonly displayName: string;
  readonly deviceId: string;
  readonly requiresRefresh: boolean;
  private transport?: Transport;
  private writer?: Writer;
  private linklan?: Linklan;
  private ping?: ReturnType<typeof setTimeout>;
  private pinging?: Promise<void>;
  private connecting?: Promise<boolean>;
  private refreshingUntil = 0;

  constructor(private peripheral: Peripheral, private reader: Reader) {
    this.deviceName = this.displayName = reader.name;
    this.deviceId = 'ble:' + peripheral.id;
    this.requiresRefresh = ['ty', 'nble', 'xesim'].includes(reader.kind);
  }

  async reconnect() {
    await this.disconnect();
    return this.connect();
  }

  async refresh() {
    return this.available || this.connect();
  }

  async connect() {
    if (this.available) return true;
    if (this.transport && !this.connecting) await this.disconnect();
    if (!this.connecting) {
      this.connecting = this.start().finally(() => {
        this.connecting = undefined;
      });
    }
    return this.connecting;
  }

  private async start(switched = false): Promise<boolean> {
    const {kind, name} = this.reader;
    const password = credentials.get(this.peripheral) ?? '';
    const transport: Transport = new Transport(this.peripheral, kind, () => {
      if (this.transport === transport) {
        this.available = false;
        clearTimeout(this.ping);
      }
    });
    this.transport = transport;
    try {
      this.description = '';
      await transport.start();
      const exchange = transport.exchange;
      if (kind === 'linklan') {
        this.linklan = new Linklan(exchange, () => crypto.getRandomValues(new Uint8Array(16)));
        await this.linklan.authenticate(password);
      } else if (kind === 'foesim') {
        await claimFoesim(exchange, installId());
      } else if (kind === 'ty') {
        const reply = await exchange([frame(tyAuth(name))], decoder(), 10000);
        if (bytesToHex(reply) !== '9000') throw new Error('Tianyu authentication failed');
      } else {
        this.writer = new Writer(exchange, transport.mtu);
        await this.writer.authenticate(name, password);
        const mode = await this.writer.send(hexToBytes('FE0D000001'));
        if (mode.length >= 3 && mode[0] === 1 && Date.now() >= this.refreshingUntil) {
          if (switched) throw new Error('Writer is still in SIM mode');
          // Only change mode at initial connection. A modem reset during a
          // profile switch temporarily reports SIM mode too.
          await this.writer.send(hexToBytes('FE0C020001')).catch(() => {});
          await this.disconnect();
          await delay(4000);
          return this.start(true);
        }
      }
      await this.openChannel();
      this.available = true;
      this.schedulePing();
      return true;
    } catch (error) {
      this.description = error instanceof Error ? error.message : 'Bluetooth connection failed';
      await this.disconnect();
      return false;
    }
  }

  private async openChannel() {
    if (this.linklan) {
      // The SCARD bridge owns the real channel. Keep the LPA on plain CLA.
      await this.linklan.open(getAIDList().split(','));
      return;
    }
    await this.transmit(APDU_TERMINAL_CAPABILITIES);
    const channel = openedChannel(await this.transmit(APDU_OPEN_CHANNEL));
    if (channel == null) throw new Error('Could not open a logical channel');
    this.channel = channel.toString(16);
    if (!(await selectSupportedAid(apdu => this.transmit(apdu), channel))) {
      await releaseChannel(apdu => this.transmit(apdu), channel);
      throw new Error(NO_AID_FOUND);
    }
  }

  private schedulePing() {
    const writer = this.writer;
    clearTimeout(this.ping);
    if (!writer || !this.available) return;
    this.ping = setTimeout(() => {
      this.pinging = writer
        .send(hexToBytes('99980000FB0000'))
        .then(
          () => {},
          () => {
            this.available = false;
          },
        )
        .finally(() => {
          this.pinging = undefined;
          this.schedulePing();
        });
    }, 12000);
  }

  async transmit(hex: string): Promise<string> {
    clearTimeout(this.ping);
    if (this.pinging) await this.pinging;
    clearTimeout(this.ping);
    const transport = this.transport;
    if (!transport) throw new Error('Bluetooth reader disconnected');
    const command = hexToBytes(hex);
    const cmd = this.reader.kind === 'foesim' ? 4 : undefined;
    try {
      const reply = this.linklan
        ? await this.linklan.transmit(command)
        : this.writer
        ? await this.writer.send(command)
        : await transport.exchange([frame(command, cmd)], decoder(cmd));
      if (reply.length < 2) throw new Error('Truncated Bluetooth response');
      this.schedulePing();
      if (this.requiresRefresh && reply[reply.length - 2] === 0x91) {
        // The handset handles proactive commands on its own SIM interface.
        return bytesToHex(reply, 0, reply.length - 2) + '9000';
      }
      return bytesToHex(reply);
    } catch (error) {
      // Unnumbered replies cannot safely be associated with another request.
      await transport.close();
      throw error;
    }
  }

  async settleSwitch() {
    if (this.reader.kind === 'foesim') {
      await delay(300);
      return;
    }
    // No idle traffic while the modem is resetting the SIM.
    clearTimeout(this.ping);
    this.refreshingUntil = Date.now() + 90000;
    await delay(this.writer ? 20000 : this.linklan ? 8000 : 1500);
    if (this.available && this.requiresRefresh) {
      try {
        await releaseChannel(apdu => this.transmit(apdu), parseInt(this.channel, 16));
        await this.openChannel();
        return;
      } catch {
        /* A modem reset may also drop the Bluetooth link. */
      }
    }
    if (!(await this.reconnect())) throw new Error('Reader unavailable after SIM refresh');
  }

  async disconnect() {
    clearTimeout(this.ping);
    const transport = this.transport;
    const release = this.available && transport?.idle && !this.pinging;
    this.available = false;
    if (release) {
      // A reader can stay powered across disconnects. Return only our channel,
      // without holding up a disconnect when the card has gone away.
      const close = this.linklan
        ? this.linklan.close()
        : releaseChannel(apdu => this.transmit(apdu), parseInt(this.channel, 16));
      await Promise.race([close.catch(() => {}), delay(1500)]);
    }
    this.transport = undefined;
    this.writer = undefined;
    this.linklan = undefined;
    this.channel = '0';
    if (transport) await transport.close();
    return true;
  }
}
