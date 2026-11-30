import { Transport } from './transport';
import { encodeMspV1, MSP } from './msp';
import { FOURWAY, crc16Xmodem } from './fourway';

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
  /** ESC ignores writes (to test verify + restore). */
  escWriteFails?: number;
}

/** Simulates enough of a Betaflight 4.5 FC to test connect / identity / mode switching. */
export class FakeFc {
  state: 'msp' | 'cli' | 'fourway' | 'rebooting' | 'gone' = 'msp';
  opens = 0;
  received: string[] = [];
  protected listeners: Array<(c: Uint8Array) => void> = [];
  private line = '';
  protected open = false;

  private initReadsLeft: number;
  sliderApplies = 0;
  /** Live data for the Receiver / Modes tabs. */
  rc = [1500, 1500, 1000, 1500, 1800, 1000, 1500, 1000];
  boxIds = [0, 1, 2, 28, 32, 33, 34, 35];
  activeModes = [1];
  get rcNow(): number[] {
    return this.rc;
  }
  get boxIdsNow(): number[] {
    return this.boxIds;
  }
  get activeNow(): number[] {
    return this.activeModes;
  }
  /** 4-way commands the app sent, to check that nothing writes to an ESC. */
  fourWayCmds: number[] = [];
  private escTarget = 0;
  /** Each ESC's settings block (from 0x1A00). */
  escEeprom: number[][] = [0, 1, 2, 3].map((i) => bluejayBlock(i === 1 || i === 2 ? 2 : 1));
  /** The rest of each ESC's 8 KB flash (the settings page lives in escEeprom). */
  escFlash: Uint8Array[] = [0, 1, 2, 3].map(() => new Uint8Array(8192).fill(0x5a));
  /** Byte address -> value, sending settings-page addresses to escEeprom. */
  private escPoke(addr: number, v: number) {
    if (addr >= 0x1a00 && addr < 0x1c00) this.escEeprom[this.escTarget][addr - 0x1a00] = v;
    else this.escFlash[this.escTarget][addr] &= v;
  }
  private escPeek(addr: number): number {
    if (addr >= 0x1a00 && addr < 0x1c00) return this.escEeprom[this.escTarget]?.[addr - 0x1a00] ?? 0xff;
    return this.escFlash[this.escTarget]?.[addr] ?? 0xff;
  }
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
    serialrx_provider: { scope: 'master', value: 'CRSF' },
    craft_name: { scope: 'master', value: '-' },
    roll_rc_rate: { scope: 'rateprofile', value: '20' },
    roll_srate: { scope: 'rateprofile', value: '67' },
    roll_expo: { scope: 'rateprofile', value: '54' },
  };

  features = new Set(['RX_SERIAL', 'OSD', 'TELEMETRY', 'ANTI_GRAVITY', 'DYNAMIC_FILTER']);
  serial: Record<string, string> = { '20': 'serial 20 1 115200 57600 0 115200', '0': 'serial 0 2048 115200 57600 0 115200', '1': 'serial 1 64 115200 57600 0 115200' };
  aux: Record<string, string> = { '0': 'aux 0 0 0 1700 2100 0 0', '1': 'aux 1 1 3 900 1300 0 0', '2': 'aux 2 32 2 1900 2100 0 0', '3': 'aux 3 0 0 900 900 0 0' };
  allowed: Record<string, string> = {
    simplified_pids_mode: 'Allowed values: OFF, RP, RPY',
    rates_type: 'Allowed values: BETAFLIGHT, RACEFLIGHT, KISS, ACTUAL, QUICK',
    dshot_bidir: 'Allowed values: OFF, ON',
    serialrx_provider: 'Allowed values: NONE, SPEK1024, SPEK2048, SBUS, SUMD, SUMH, XB-B, XB-B-RJ01, IBUS, JETIEXBUS, CRSF, SRXL, CUSTOM, FPORT, SRXL2, GHST',
    craft_name: 'String length: 1 - 16',
  };

  protected dumpScope(scope: string): string {
    if (scope === 'master') {
      const extra = [...[...this.features].map((x) => `feature ${x}`), ...Object.values(this.serial), ...Object.values(this.aux)];
      return [...extra, ...Object.entries(this.settings).filter(([, v]) => v.scope === scope).map(([k, v]) => `set ${k} = ${v.value}`)].join('\n');
    }
    return Object.entries(this.settings)
      .filter(([, v]) => v.scope === scope)
      .map(([k, v]) => `set ${k} = ${v.value}`)
      .join('\n');
  }

  constructor(public opts: FakeFcOptions = {}) {
    this.initReadsLeft = opts.bootReads ?? 0;
  }

  /** Returns [centivolts, cells, stateName, stateCode] for the next battery read. */
  protected batteryRead(): [number, number, string, number] {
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

  protected send(s: string | Uint8Array) {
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
      } else if (cmd === MSP.RC) {
        const p: number[] = [];
        for (const v of this.rcNow) p.push(v & 0xff, v >> 8);
        this.send(reply(cmd, new Uint8Array(p)));
      } else if (cmd === MSP.BOXIDS) {
        this.send(reply(cmd, new Uint8Array(this.boxIdsNow)));
      } else if (cmd === MSP.STATUS) {
        const p = new Uint8Array(16);
        const active = this.activeNow;
        this.boxIdsNow.forEach((id, n) => { if (active.includes(id)) p[6 + (n >> 3)] |= 1 << (n & 7); });
        this.send(reply(cmd, p));
      } else if (cmd === MSP.RAW_IMU || cmd === MSP.ATTITUDE || cmd === MSP.ALTITUDE || cmd === MSP.RAW_GPS || cmd === MSP.MOTOR || cmd === MSP.MOTOR_TELEMETRY) {
        this.send(reply(cmd, this.sensorReply(cmd)));
      } else if (cmd === MSP.ACC_CALIBRATION) {
        this.accCalibrations++;
        this.send(reply(cmd, new Uint8Array()));
      } else if (cmd === MSP.SET_MOTOR) {
        const n = bytes[3];
        const p = bytes.slice(5, 5 + n);
        this.motorValues = Array.from({ length: 8 }, (_, i) => p[i * 2] | (p[i * 2 + 1] << 8));
        this.motorHistory.push(this.motorValues.slice());
        this.send(reply(cmd, new Uint8Array()));
      } else if (cmd === MSP.SET_PASSTHROUGH) {
        this.state = 'fourway';
        this.send(reply(cmd, new Uint8Array([this.o.escCount])));
      }
    }
  }

  accCalibrations = 0;
  motorValues: number[] = new Array(8).fill(1000);
  motorHistory: number[][] = [];

  /** Pretend sensors: a quad sitting almost level, gently rocking; no GPS fix. */
  protected sensorReply(cmd: number): Uint8Array {
    const t = (Date.now() % 100000) / 1000;
    const out: number[] = [];
    const w16 = (v: number) => out.push(v & 0xff, (v >> 8) & 0xff);
    const w32 = (v: number) => out.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
    const roll = 3 * Math.sin(t * 0.7);
    const pitch = 2 * Math.cos(t * 0.5);
    if (cmd === MSP.RAW_IMU) {
      w16(Math.round(2048 * Math.sin((roll * Math.PI) / 180)));
      w16(Math.round(-2048 * Math.sin((pitch * Math.PI) / 180)));
      w16(2048);
      w16(Math.round(2.1 * Math.cos(t * 0.7) + (Math.random() - 0.5) * 2));
      w16(Math.round(-1 * Math.sin(t * 0.5) + (Math.random() - 0.5) * 2));
      w16(Math.round((Math.random() - 0.5) * 2));
      w16(0); w16(0); w16(0);
    } else if (cmd === MSP.ATTITUDE) {
      w16(Math.round(roll * 10)); w16(Math.round(pitch * 10)); w16(Math.round((t * 5) % 360));
    } else if (cmd === MSP.ALTITUDE) {
      w32(Math.round(20 * Math.sin(t / 4))); w16(0);
    } else if (cmd === MSP.RAW_GPS) {
      out.push(0, 0); w32(0); w32(0); w16(0); w16(0); w16(0); w16(0);
    } else if (cmd === MSP.MOTOR) {
      for (let i = 0; i < 8; i++) w16(i < 4 ? this.motorValues[i] : 0);
    } else if (cmd === MSP.MOTOR_TELEMETRY) {
      out.push(4);
      for (let i = 0; i < 4; i++) {
        const v = this.motorValues[i];
        w32(v > 1000 ? Math.round((v - 1000) * 60) : 0); w16(0); out.push(30); w16(0); w16(0); w16(0);
      }
    }
    return new Uint8Array(out);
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

  protected answer(cmd: string) {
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
    const pr = cmd.match(/^profile\s+(\d+)$/);
    if (pr) {
      if (Number(pr[1]) > 3) return out('###ERROR IN profile: INVALID PROFILE###');
      o.profile = Number(pr[1]);
      return out(`profile ${o.profile}`);
    }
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
    const get = cmd.match(/^get\s+(\S+)$/);
    if (get) {
      const hits = Object.entries(this.settings).filter(([k]) => k.includes(get[1]));
      if (!hits.length) return out(`###ERROR IN get: INVALID NAME: ${get[1]}###`);
      return out(hits.map(([k, v]) => `${k} = ${v.value}\n${this.allowed[k] ?? 'Allowed range: 0 - 250'}\nDefault value: x`).join('\n\n'));
    }
    if (cmd === 'feature') return out(`Enabled: ${[...this.features].join(' ')}\nAvailable: RX_SERIAL OSD TELEMETRY AIRMODE ANTI_GRAVITY DYNAMIC_FILTER LED_STRIP`);
    const feat = cmd.match(/^feature\s+(-?)(\S+)$/);
    if (feat) {
      if (feat[1]) this.features.delete(feat[2]);
      else this.features.add(feat[2]);
      return out(`Feature ${feat[2]} ${feat[1] ? 'disabled' : 'enabled'}`);
    }
    const ser = cmd.match(/^serial\s+(\d+)\s/);
    if (ser) {
      this.serial[ser[1]] = cmd;
      return out('');
    }
    const aux = cmd.match(/^aux\s+(\d+)\s/);
    if (aux) {
      this.aux[aux[1]] = cmd;
      return out('');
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
    this.fourWayCmds.push(bytes[1]);
    let params: number[] = [0];
    let ack = 0;
    if (bytes[1] === FOURWAY.DeviceInitFlash) {
      const target = bytes[5];
      this.escTarget = target;
      if (target >= (this.opts.escCount ?? 4)) ack = 0x04; // ACK_I_INVALID_CHANNEL
      else params = [0xb2, 0xe8, 0x00, 0x01]; // EFM8BB21 signature, SiLabs bootloader mode
    } else if (bytes[1] === FOURWAY.DevicePageErase) {
      const mem = this.escEeprom[this.escTarget];
      if (bytes[5] === 0x1a00 / 512 && mem) mem.fill(0xff);
      else if (bytes[5] < 0x1a00 / 512) this.escFlash[this.escTarget].fill(0xff, bytes[5] * 512, (bytes[5] + 1) * 512);
      else ack = 0x09; // the bootloader refuses its own pages
    } else if (bytes[1] === FOURWAY.DeviceWrite) {
      const addr = (bytes[2] << 8) | bytes[3];
      const n = bytes[4] === 0 ? 256 : bytes[4];
      const data = (this.opts.escWriteFails ?? 0) > 0 && this.opts.escWriteFails!-- > 0 ? [] : Array.from(bytes.slice(5, 5 + n));
      data.forEach((v, i) => this.escPoke(addr + i, v));
    } else if (bytes[1] === FOURWAY.DeviceRead) {
      const addr = (bytes[2] << 8) | bytes[3];
      const n = bytes[5] === 0 ? 256 : bytes[5];
      params = Array.from({ length: n }, (_, i) => this.escPeek(addr + i));
    }
    const frame = new Uint8Array([0x2e, bytes[1], bytes[2], bytes[3], params.length & 0xff, ...params, ack]);
    const crc = crc16Xmodem(frame);
    this.send(new Uint8Array([...frame, crc >> 8, crc & 0xff]));
  }
}

function reply(cmd: number, payload: Uint8Array): Uint8Array {
  const req = encodeMspV1(cmd, payload);
  req[2] = 0x3e; // '>'
  return req;
}

/** A Bluejay 0.21 settings block like Kyle's AERO SELFIE ESC (J-H-70, 24kHz, 22.5°, demag high, 140 °C). */
export function bluejayBlock(direction = 1): number[] {
  const b = new Array(0xff).fill(0xff);
  Object.assign(b, { 0: 0, 1: 21, 2: 208, 4: 51, 5: 1, 6: 0, 7: 12, 9: 9, 10: 24, 11: direction, 16: 255, 21: 4, 27: 40, 28: 80, 29: 4, 31: 3, 35: 7, 39: 0, 40: 0, 41: 2, 42: 0 });
  const put = (off: number, s: string) => { for (let i = 0; i < 16; i++) b[off + i] = i < s.length ? s.charCodeAt(i) : 0x20; };
  put(0x40, '#J_H_70#');
  put(0x50, '#BLHELI$EFM8B21#');
  put(0x60, 'Bluejay');
  // A short melody: bpm 125, octave 5, duration 4, then (temp4, temp3) pairs, then zeros.
  const mel = [0, 125, 5, 4, 200, 60, 200, 45, 0, 0];
  for (let i = 0; i < 128; i++) b[0x70 + i] = mel[i] ?? 0;
  b[0xf0] = 0; b[0xf1] = 0;
  return b;
}
