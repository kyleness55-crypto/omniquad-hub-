import { Transport } from '../src/core/transport';
import { encodeMspV1, MSP } from '../src/core/msp';
import { FOURWAY, crc16Xmodem } from '../src/core/fourway';

export interface FakeFcOptions {
  versionLine?: string;
  boardName?: string;
  voltageCenti?: number; // e.g. 2484
  cells?: number;
  profile?: number;
  diff?: string;
  escCount?: number;
  /** Simulate a FC that never answers in CLI. */
  silent?: boolean;
  /** Simulate a FC that doesn't come back from 4-way without a replug. */
  stuckAfterEscExit?: boolean;
  /** After each boot, this many battery reads report INIT (0S, half voltage) like a real FC does. */
  bootReads?: number;
}

/** Simulates enough of a Betaflight 4.5 FC to test connect / identity / mode switching. */
export class FakeFc {
  state: 'msp' | 'cli' | 'fourway' | 'rebooting' | 'gone' = 'msp';
  opens = 0;
  received: string[] = [];
  private listeners: Array<(c: Uint8Array) => void> = [];
  private line = '';
  private open = false;

  private initReadsLeft: number;
  sliderApplies = 0;
  /** A few real 4.5.5 defaults (Kyle's quad), enough for the PID Tuning tab. */
  settings: Record<string, { scope: 'master' | 'profile' | 'rateprofile'; value: string }> = {
    gyro_lpf1_static_hz: { scope: 'master', value: '250' },
    dyn_notch_count: { scope: 'master', value: '3' },
    rpm_filter_min_hz: { scope: 'master', value: '80' },
    dshot_bidir: { scope: 'master', value: 'ON' },
    p_roll: { scope: 'profile', value: '45' },
    d_roll: { scope: 'profile', value: '40' },
    simplified_pids_mode: { scope: 'profile', value: 'RPY' },
    simplified_d_gain: { scope: 'profile', value: '100' },
    motor_output_limit: { scope: 'profile', value: '92' },
    rates_type: { scope: 'rateprofile', value: 'ACTUAL' },
    roll_rc_rate: { scope: 'rateprofile', value: '20' },
    roll_srate: { scope: 'rateprofile', value: '67' },
    roll_expo: { scope: 'rateprofile', value: '54' },
  };

  private dumpScope(scope: string): string {
    return Object.entries(this.settings)
      .filter(([, v]) => v.scope === scope)
      .map(([k, v]) => `set ${k} = ${v.value}`)
      .join('\n');
  }

  constructor(public opts: FakeFcOptions = {}) {
    this.initReadsLeft = opts.bootReads ?? 0;
  }

  /** Returns [centivolts, cells, stateName, stateCode] for the next battery read. */
  private batteryRead(): [number, number, string, number] {
    if (this.initReadsLeft > 0) {
      this.initReadsLeft--;
      return [Math.round(this.o.voltageCenti / 2), 0, 'INIT', 4];
    }
    return [this.o.voltageCenti, this.o.cells, 'OK', 0];
  }

  get o() {
    return {
      versionLine: '# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025 / 08:47:02 (77d01ba3b) MSP API: 1.46',
      boardName: 'SPEEDYBEEF405V4',
      voltageCenti: 2484,
      cells: 6,
      profile: 0,
      diff: '# diff all\n\n# version\n' + '# Betaflight / STM32F405 (S405) 4.5.5\n\nprofile 0\nset motor_output_limit = 92\n',
      escCount: 4,
      ...this.opts,
    };
  }

  /** What the OS port list would show right now. */
  listPorts() {
    if (this.state === 'rebooting' || this.state === 'gone') return [];
    return [
      { path: 'COM3', vendorId: '0483', productId: '5740', manufacturer: 'STMicroelectronics' },
      { path: 'COM1', manufacturer: '(Standard port types)' },
    ];
  }

  /** Called by the fake sleep: finishes a pending reboot. */
  tick() {
    if (this.state === 'rebooting') {
      this.state = 'msp';
      this.initReadsLeft = this.opts.bootReads ?? 0;
    }
  }

  transport(): Transport {
    if (this.state === 'rebooting' || this.state === 'gone') throw new Error('File not found');
    this.opens++;
    this.open = true;
    return {
      write: async (data) => this.onWrite(typeof data === 'string' ? Buffer.from(data, 'latin1') : data),
      onData: (cb) => {
        this.listeners.push(cb);
        return () => {
          this.listeners = this.listeners.filter((l) => l !== cb);
        };
      },
      close: async () => {
        this.open = false;
        this.listeners = [];
      },
      isOpen: () => this.open,
    };
  }

  private send(s: string | Uint8Array) {
    const bytes = typeof s === 'string' ? Buffer.from(s, 'latin1') : s;
    // deliver asynchronously like a real port
    setTimeout(() => this.listeners.forEach((l) => l(bytes)), 0);
  }

  private onWrite(bytes: Uint8Array) {
    if (this.opts.silent) return;
    if (this.state === 'msp') return this.onMsp(bytes);
    if (this.state === 'cli') return this.onCli(Buffer.from(bytes).toString('latin1'));
    if (this.state === 'fourway') return this.onFourWay(bytes);
  }

  private onMsp(bytes: Uint8Array) {
    if (bytes.length === 1 && bytes[0] === 0x23) {
      this.state = 'cli';
      this.send("\r\nEntering CLI Mode, type 'exit' to reboot, or 'help'\r\n\r\n# ");
      return;
    }
    if (bytes[0] === 0x24 && bytes[1] === 0x4d && bytes[2] === 0x3c) {
      const cmd = bytes[4];
      if (cmd === MSP.BATTERY_STATE) {
        const [v, cells, , code] = this.batteryRead();
        const p = new Uint8Array([cells, 0, 0, Math.round(v / 10), 0, 0, 0, 0, code, v & 0xff, v >> 8]);
        this.send(reply(cmd, p));
      } else if (cmd === MSP.SET_PASSTHROUGH) {
        this.state = 'fourway';
        this.send(reply(cmd, new Uint8Array([this.o.escCount])));
      }
    }
  }

  private onCli(text: string) {
    this.line += text;
    let idx: number;
    while ((idx = this.line.search(/\r?\n/)) >= 0) {
      const cmd = this.line.slice(0, idx).trim();
      this.line = this.line.slice(idx).replace(/^\r?\n/, '');
      this.received.push(cmd);
      this.answer(cmd);
    }
  }

  private answer(cmd: string) {
    const o = this.o;
    const out = (body: string) => this.send(`${cmd}\r\n${body.replace(/\n/g, '\r\n')}\r\n\r\n# `);
    if (cmd === 'version') return out(`${o.versionLine}\n# config rev: 1234567\n# board: manufacturer_id: SPBE, board_name: ${o.boardName}`);
    if (cmd === 'status') {
      const [v, cells, st] = this.batteryRead();
      return out(
        `MCU F405 Clock=168MHz (PLLP-HSE), Vref=3.31V, Core temp=38degC\nCPU:12%, cycle time: 125, GYRO rate: 8000, RX rate: 0, System rate: 9\n` +
          `Voltage: ${v} * 0.01V (${cells}S battery - ${st})\nI2C Errors: 0\nArming disable flags: RXLOSS CLI MSP`,
      );
    }
    if (cmd === 'profile') return out(`profile ${o.profile}`);
    if (cmd === 'diff all') return out(o.diff);
    if (cmd === 'dump master') return out('# master\n' + this.dumpScope('master'));
    if (cmd === 'dump profile') return out(`# profile\nprofile ${o.profile}\n\n` + this.dumpScope('profile'));
    if (cmd === 'dump rates') return out('# rateprofile\nrateprofile 0\n\n' + this.dumpScope('rateprofile'));
    const set = cmd.match(/^set\s+(\S+)\s*=\s*(.*)$/);
    if (set) {
      if (!(set[1] in this.settings)) return out(`###ERROR IN set: INVALID NAME: ${set[1]}###`);
      this.settings[set[1]].value = set[2];
      return out(`${set[1]} set to ${set[2]}`);
    }
    if (cmd === 'simplified_tuning apply') {
      this.sliderApplies++;
      return out('Applied simplified tuning.');
    }
    if (cmd === 'exit' || cmd === 'save') {
      this.send(`${cmd}\r\n\r\nRebooting`);
      this.state = 'rebooting';
      this.open = false;
      this.listeners = [];
      return;
    }
    if (cmd === '' || cmd.startsWith('#')) return this.send('\r\n# ');
    return out('');
  }

  private onFourWay(bytes: Uint8Array) {
    if (bytes[0] !== 0x2f) return;
    if (bytes[1] === FOURWAY.InterfaceExit) {
      // Real FCs reset the ESC lines and return to MSP; no reply.
      this.state = this.opts.stuckAfterEscExit ? 'gone' : 'msp';
      return;
    }
    const frame = new Uint8Array([0x2e, bytes[1], bytes[2], bytes[3], 1, 0, 0]);
    const crc = crc16Xmodem(frame);
    this.send(new Uint8Array([...frame, crc >> 8, crc & 0xff]));
  }
}

function reply(cmd: number, payload: Uint8Array): Uint8Array {
  const req = encodeMspV1(cmd, payload);
  req[2] = 0x3e; // '>'
  return req;
}
