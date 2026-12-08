/**
 * Practice mode: a pretend flight controller built from a snapshot of the user's real one, so every tab
 * can be tried with no quad plugged in. Nothing here touches a serial port or the backups folder.
 *
 * The snapshot is taken quietly while the real quad is connected (the same dumps the tabs already
 * read). Without one, practice mode starts from the latest backup (diff all) and fills settings that
 * aren't in it with placeholders, and says so.
 */
import { FakeFc, bluejayBlock } from './sim-fc';
import { SETTINGS } from './settings';
import { parseDiff, DiffEntry } from './diff';
import LOOKUPS from './sim-lookups.json';

export interface PracticeSnapshot {
  at?: string;
  version?: string;
  status?: string;
  profile?: string;
  diff?: string;
  dumpMaster?: string;
  dumpProfile?: string;
  dumpRates?: string;
  feature?: string;
  /** Raw `get name` answers seen on the real FC, for exact allowed values. */
  gets?: Record<string, string>;
  /** Each ESC's settings block as last read. */
  escRaw?: number[][];
}

type Scope = 'master' | 'profile' | 'rateprofile';
interface Val { scope: Scope; value: string }

const lookups = LOOKUPS as Record<string, string[]>;

/** Betaflight 4.5 base PIDs the simplified-tuning sliders scale (roll, pitch, yaw). */
const BASE = {
  p: [45, 47, 45],
  i: [80, 84, 80],
  d: [40, 46, 0],
  d_min: [30, 34, 0],
  f: [120, 125, 120],
};

/**
 * Betaflight 4.5 defaults for the settings the tabs use most, so a backup-only practice quad looks
 * right. Anything else gets a safe placeholder. Practice mode says when values are placeholders.
 */
const DEFAULTS: Record<string, string> = {
  p_roll: '45', i_roll: '80', d_roll: '40', d_min_roll: '30', f_roll: '120',
  p_pitch: '47', i_pitch: '84', d_pitch: '46', d_min_pitch: '34', f_pitch: '125',
  p_yaw: '45', i_yaw: '80', d_yaw: '0', d_min_yaw: '0', f_yaw: '120',
  simplified_pids_mode: 'RPY', simplified_master_multiplier: '100', simplified_i_gain: '100', simplified_d_gain: '100', simplified_pi_gain: '100',
  simplified_dmax_gain: '100', simplified_feedforward_gain: '100', simplified_pitch_d_gain: '100', simplified_pitch_pi_gain: '100',
  simplified_dterm_filter: 'ON', simplified_dterm_filter_multiplier: '100', simplified_gyro_filter: 'ON', simplified_gyro_filter_multiplier: '100',
  gyro_lpf1_type: 'PT1', gyro_lpf1_static_hz: '250', gyro_lpf1_dyn_min_hz: '250', gyro_lpf1_dyn_max_hz: '500', gyro_lpf2_type: 'PT1', gyro_lpf2_static_hz: '500',
  dterm_lpf1_type: 'PT1', dterm_lpf1_static_hz: '75', dterm_lpf1_dyn_min_hz: '75', dterm_lpf1_dyn_max_hz: '150', dterm_lpf2_type: 'PT1', dterm_lpf2_static_hz: '150',
  dyn_notch_count: '3', dyn_notch_q: '300', dyn_notch_min_hz: '100', dyn_notch_max_hz: '600',
  rpm_filter_harmonics: '3', rpm_filter_q: '500', rpm_filter_min_hz: '100', rpm_filter_fade_range_hz: '50', rpm_filter_lpf_hz: '150',
  motor_pwm_protocol: 'DSHOT600', dshot_bidir: 'OFF', motor_output_limit: '100', dyn_idle_min_rpm: '0', dshot_idle_value: '550',
  rates_type: 'ACTUAL', quickrates_rc_expo: 'OFF', roll_rate_limit: '1998', pitch_rate_limit: '1998', yaw_rate_limit: '1998', roll_rc_rate: '7', pitch_rc_rate: '7', yaw_rc_rate: '7', roll_srate: '67', pitch_srate: '67', yaw_srate: '67',
  roll_expo: '0', pitch_expo: '0', yaw_expo: '0', thr_mid: '50', thr_expo: '0',
  anti_gravity_gain: '80', iterm_relax: 'RP', iterm_relax_type: 'SETPOINT', iterm_relax_cutoff: '15',
  feedforward_averaging: 'OFF', feedforward_smooth_factor: '25', feedforward_jitter_factor: '7', feedforward_boost: '15', feedforward_max_rate_limit: '90',
  vbat_min_cell_voltage: '330', vbat_max_cell_voltage: '430', vbat_warning_cell_voltage: '350', small_angle: '25', craft_name: '-',
  angle_limit: '60', angle_p_gain: '50', angle_feedforward: '50', angle_feedforward_smoothing_ms: '80', angle_earth_ref: '100',
  horizon_level_strength: '75', horizon_limit_sticks: '75', horizon_limit_degrees: '135', horizon_ignore_sticks: 'OFF', horizon_delay_ms: '500',
  acro_trainer_angle_limit: '20', acc_trim_pitch: '0', acc_trim_roll: '0',
};
const DEFAULT_FEATURES = ['RX_SERIAL', 'TELEMETRY', 'OSD', 'AIRMODE', 'ANTI_GRAVITY', 'DYNAMIC_FILTER'];

function placeholder(name: string): string {
  if (DEFAULTS[name] !== undefined) return DEFAULTS[name];
  const s = SETTINGS[name];
  if (!s) return '0';
  if (s.lookup) return lookups[s.lookup]?.[0] ?? '0';
  if (s.type === 'STRING') return '-';
  if (s.array) return '0';
  if (s.min !== undefined && s.min > 0) return String(s.min);
  return '0';
}

function statusVolts(status?: string): { centi?: number; cells?: number } {
  const m = status?.match(/Voltage:\s*(\d+)\s*\*\s*0\.01V\s*\((\d+)S/);
  return m ? { centi: Number(m[1]), cells: Number(m[2]) } : {};
}

export class PracticeFc extends FakeFc {
  /** True when every setting came from a real dump; false when some are placeholders. */
  readonly complete: boolean;
  readonly source: string;
  private current = new Map<string, Val>();
  private saved = new Map<string, Val>();
  /** Non-`set` config lines (feature, serial, aux, map, resource...), keyed by command and index. */
  private lines = new Map<string, string>();
  private savedLines = new Map<string, string>();
  private gets: Record<string, string>;
  private diffEntries: DiffEntry[];
  private t0 = Date.now();

  constructor(private snap: PracticeSnapshot) {
    const v = statusVolts(snap.status);
    super(defined({
      versionLine: snap.version?.split(/\r?\n/).find((l) => l.startsWith('# Betaflight')) ?? undefined,
      boardName: snap.version?.match(/board_name:\s*(\S+)/)?.[1] ?? snap.diff?.match(/^board_name\s+(\S+)/m)?.[1],
      voltageCenti: v.centi && v.cells ? v.centi : 2484,
      cells: v.cells || 6,
      profile: Number(snap.profile?.match(/profile\s+(\d+)/)?.[1] ?? 0),
      escCount: 4,
    }));
    this.gets = { ...(snap.gets ?? {}) };
    this.diffEntries = parseDiff(snap.diff ?? '').entries;
    const fromDumps = !!(snap.dumpMaster && snap.dumpProfile && snap.dumpRates);
    this.complete = fromDumps;
    this.source = fromDumps ? `your quad's settings from ${snap.at ?? 'the last connection'}` : snap.diff ? `your latest backup${snap.at ? ` (${snap.at})` : ''}` : 'Betaflight placeholders';

    if (!fromDumps) for (const name of Object.keys(SETTINGS)) this.current.set(name, { scope: SETTINGS[name].scope, value: placeholder(name) });
    const take = (text: string | undefined, scope: Scope) => {
      for (const e of parseDiff(text ?? '').entries) {
        const set = e.line.match(/^set\s+(\S+)\s*=\s*(.*)$/);
        if (set) this.current.set(set[1], { scope, value: set[2].trim() });
        else if (scope === 'master') this.lines.set(e.key, e.line);
      }
    };
    if (fromDumps) {
      take(snap.dumpMaster, 'master');
      take(snap.dumpProfile, 'profile');
      take(snap.dumpRates, 'rateprofile');
    } else {
      // From a diff: global settings + profile 0 + rateprofile 0.
      for (const e of this.diffEntries) {
        const set = e.line.match(/^set\s+(\S+)\s*=\s*(.*)$/);
        const scope: Scope = e.scope.startsWith('rateprofile') ? 'rateprofile' : e.scope.startsWith('profile') ? 'profile' : 'master';
        if (set && (scope === 'master' || / 0$/.test(e.scope))) this.current.set(set[1], { scope: SETTINGS[set[1]]?.scope ?? scope, value: set[2].trim() });
        else if (!set && scope === 'master') this.lines.set(e.key, e.line);
      }
    }
    // Features: from the `feature` answer when we have it, else from feature lines.
    const enabled = snap.feature?.match(/Enabled:[ \t]*(.*)/)?.[1]?.trim().split(/\s+/).filter(Boolean);
    const fromDiff = new Set(DEFAULT_FEATURES);
    for (const [k, l] of this.lines) if (k.startsWith('feature ')) (/feature\s+-/.test(l) ? fromDiff.delete(k.slice(8)) : fromDiff.add(k.slice(8)));
    this.features = new Set(enabled ?? fromDiff);
    for (const k of [...this.lines.keys()]) if (k.startsWith('feature ')) this.lines.delete(k);
    this.availableFeatures = snap.feature?.match(/Available:\s*(.*)/)?.[1]?.trim() ?? 'RX_PPM INFLIGHT_ACC_CAL RX_SERIAL MOTOR_STOP SERVO_TILT SOFTSERIAL GPS RANGEFINDER TELEMETRY 3D RX_PARALLEL_PWM RX_MSP RSSI_ADC LED_STRIP DISPLAY OSD CHANNEL_FORWARDING TRANSPONDER AIRMODE RX_SPI ESC_SENSOR ANTI_GRAVITY DYNAMIC_FILTER';
    this.saved = clone(this.current);
    this.savedLines = new Map(this.lines);
    this.savedFeatures = new Set(this.features);
    // Sticks centred, throttle low, switches low; the live view gently moves the sticks.
    this.escEeprom = snap.escRaw?.length ? snap.escRaw.map((b) => [...b]) : [0, 1, 2, 3].map((i) => bluejayBlock(i === 1 || i === 2 ? 2 : 1));
  }

  private availableFeatures: string;

  /** The practice FC "reboots" instantly. */
  override transport() {
    this.tick();
    return super.transport();
  }
  override listPorts() {
    this.tick();
    return [{ path: 'PRACTICE', vendorId: '0483', productId: '5740', manufacturer: 'OmniQuad practice quad' }];
  }
  private savedFeatures = new Set<string>();

  /** Unsaved changes in the pretend FC (thrown away on reboot, like the real one). */
  get dirty(): boolean {
    return [...this.current].some(([k, v]) => this.saved.get(k)?.value !== v.value) || [...this.lines].some(([k, l]) => this.savedLines.get(k) !== l);
  }

  /** Moving sticks for the live view: slow circles on roll/pitch, yaw sweeps, throttle low. */
  override get rcNow(): number[] {
    const s = (Date.now() - this.t0) / 1000;
    const aux = (n: number) => this.auxValue[n] ?? 1000;
    return [Math.round(1500 + 300 * Math.sin(s)), Math.round(1500 + 300 * Math.cos(s)), 1000 + Math.round(150 * (1 + Math.sin(s / 3))), Math.round(1500 + 200 * Math.sin(s / 2)), aux(0), aux(1), aux(2), aux(3)];
  }

  /** Switch positions the practice quad pretends to have (AUX1..AUX4). */
  auxValue: number[] = [1000, 1000, 1000, 1000];

  override get boxIdsNow(): number[] {
    const ids = new Set<number>([0, 1, 2]);
    for (const l of this.lines.values()) {
      const a = l.match(/^aux\s+\d+\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
      if (a && Number(a[4]) > Number(a[3])) ids.add(Number(a[1]));
    }
    return [...ids].sort((x, y) => x - y);
  }

  override get activeNow(): number[] {
    const rc = this.rcNow;
    const on = new Set<number>();
    for (const l of this.lines.values()) {
      const a = l.match(/^aux\s+\d+\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
      if (!a) continue;
      const [box, ch, lo, hi] = a.slice(1).map(Number);
      const v = rc[4 + ch];
      if (hi > lo && v >= lo && v < hi) on.add(box);
    }
    return [...on];
  }

  protected override dumpScope(scope: string): string {
    const sets = [...this.current].filter(([, v]) => v.scope === scope).map(([k, v]) => `set ${k} = ${v.value}`);
    if (scope !== 'master') return sets.join('\n');
    const feats = [...this.features].map((f) => `feature ${f}`);
    return [...feats, ...this.lines.values(), ...sets].join('\n');
  }

  private diffText(): string {
    const scopes = new Map<string, string[]>();
    const add = (scope: string, line: string) => {
      if (!scopes.has(scope)) scopes.set(scope, []);
      scopes.get(scope)!.push(line);
    };
    const p = this.o.profile;
    const keyOf = (e: { scope: string; key: string }) => `${e.scope}|${e.key}`;
    const entries = new Map(this.diffEntries.map((e) => [keyOf(e), e.line]));
    for (const [k, v] of this.current) {
      const scope = v.scope === 'master' ? 'global' : v.scope === 'profile' ? `profile ${p}` : 'rateprofile 0';
      const key = `${scope}|${k}`;
      const was = this.saved.get(k)?.value;
      const inDiff = entries.has(key);
      if (inDiff || was !== v.value) entries.set(key, `set ${k} = ${v.value}`);
    }
    for (const l of this.lines.values()) {
      const e = parseDiff(l).entries[0];
      if (e) entries.set(keyOf({ scope: 'global', key: e.key }), l);
    }
    for (const [key, line] of entries) add(key.split('|')[0], line);
    const out = [`# diff all`, '', '# version', this.o.versionLine, '', `board_name ${this.o.boardName}`, ''];
    out.push(...[...this.features].map((f) => `feature ${f}`));
    for (const [scope, ls] of scopes) {
      if (scope !== 'global') out.push('', scope);
      out.push(...ls.filter((l) => !l.startsWith('feature ')));
    }
    return out.join('\n');
  }

  private getAnswer(name: string): string | undefined {
    const v = this.current.get(name);
    if (!v) return undefined;
    const raw = this.gets[name]?.split(/\r?\n\s*\r?\n/).find((b) => b.trim().startsWith(`${name} =`));
    if (raw) return raw.trim().replace(new RegExp(`^${name} = .*$`, 'm'), `${name} = ${v.value}`);
    const s = SETTINGS[name];
    let allowed = 'Allowed range: 0 - 255';
    if (s?.lookup && lookups[s.lookup]) allowed = `Allowed values: ${lookups[s.lookup].join(', ')}`;
    else if (s?.type === 'STRING') allowed = 'String length: 1 - 16';
    else if (s?.array) allowed = 'Array length: 1';
    else if (s?.min !== undefined && s?.max !== undefined) allowed = `Allowed range: ${s.min} - ${s.max}`;
    return `${name} = ${v.value}\n${allowed}\nDefault value: ${placeholder(name)}`;
  }

  /** What simplified_tuning apply does on Betaflight 4.5 (PID part). */
  private applySliders() {
    const g = (n: string, d = 100) => Number(this.current.get(`simplified_${n}`)?.value ?? d) / 100;
    const mode = (this.current.get('simplified_pids_mode')?.value ?? 'OFF').toUpperCase();
    if (mode === 'OFF') return;
    const m = g('master_multiplier');
    const axes = mode === 'RPY' ? [0, 1, 2] : [0, 1];
    const names = ['roll', 'pitch', 'yaw'];
    for (const a of axes) {
      const pi = g('pi_gain') * (a === 1 ? g('pitch_pi_gain') : 1);
      const dd = g('d_gain') * (a === 1 ? g('pitch_d_gain') : 1);
      const dmin = BASE.d_min[a] * m * dd;
      const dmax = dmin + (BASE.d[a] - BASE.d_min[a]) * m * dd * g('dmax_gain');
      const set = (k: string, v: number) => {
        const name = `${k}_${names[a]}`;
        if (this.current.has(name) || !this.complete) this.current.set(name, { scope: 'profile', value: String(Math.floor(v + 1e-6)) });
      };
      set('p', BASE.p[a] * m * pi);
      set('i', BASE.i[a] * m * pi * g('i_gain'));
      set('d', dmax);
      set('d_min', dmin);
      set('f', BASE.f[a] * m * g('feedforward_gain'));
    }
  }

  protected override answer(cmd: string): void {
    const out = (body: string) => this.send(`${cmd}\r\n${body.replace(/\n/g, '\r\n')}\r\n\r\n# `);
    if (cmd === 'diff all' || cmd === 'diff') return out(this.diffText());
    const set = cmd.match(/^set\s+(\S+)\s*=\s*(.*)$/);
    if (set) {
      const cur = this.current.get(set[1]);
      if (!cur) return out(`###ERROR IN set: INVALID NAME: ${set[1]}###`);
      const s = SETTINGS[set[1]];
      const val = set[2].trim();
      if (s?.lookup && lookups[s.lookup]) {
        const hit = lookups[s.lookup].find((o) => o.toUpperCase() === val.toUpperCase());
        if (!hit) return out(`###ERROR IN set: INVALID VALUE: ${val}###`);
        cur.value = hit;
      } else if (s && s.min !== undefined && s.max !== undefined && !s.lookup && s.type !== 'STRING' && !s.array) {
        const n = Number(val);
        if (!Number.isFinite(n) || n < s.min || n > s.max) return out(`###ERROR IN set: VALUE OUT OF RANGE: ${val}###`);
        cur.value = String(n);
      } else cur.value = val;
      return out(`${set[1]} set to ${cur.value}`);
    }
    const get = cmd.match(/^get\s+(\S+)$/);
    if (get) {
      const hits = [...this.current.keys()].filter((k) => k.includes(get[1])).slice(0, 40);
      if (!hits.length) return out(`###ERROR IN get: INVALID NAME: ${get[1]}###`);
      return out(hits.map((k) => this.getAnswer(k)!).join('\n\n'));
    }
    if (cmd === 'feature') return out(`Enabled: ${[...this.features].join(' ')}\nAvailable: ${this.availableFeatures}`);
    const line = cmd.match(/^(serial|aux|map|resource|adjrange|rxrange|vtx|led|color|mode_color|beacon|rxfail|servo|smix|mmix|vtxtable)\s+(\S+)/);
    if (line && cmd.split(/\s+/).length > 2) {
      const key = `${line[1]} ${line[2]}`;
      this.lines.set(key, cmd);
      return out('');
    }
    if (cmd === 'simplified_tuning apply') {
      this.sliderApplies++;
      this.applySliders();
      return out('Applied simplified tuning.');
    }
    if (cmd === 'save') {
      this.saved = clone(this.current);
      this.savedLines = new Map(this.lines);
      this.savedFeatures = new Set(this.features);
    } else if (cmd === 'exit') {
      this.current = clone(this.saved);
      this.lines = new Map(this.savedLines);
      this.features = new Set(this.savedFeatures);
    }
    if (cmd === 'save' || cmd === 'exit') {
      // Practice FC "reboots" instantly; the app reconnects on its own schedule.
      this.send(`${cmd}\r\n\r\nRebooting`);
      this.state = 'rebooting';
      this.open = false;
      this.listeners = [];
      return;
    }
    super.answer(cmd);
  }
}

function defined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function clone(m: Map<string, Val>): Map<string, Val> {
  return new Map([...m].map(([k, v]) => [k, { ...v }]));
}
