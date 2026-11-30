/**
 * Generic Betaflight settings tabs (Configuration, Receiver, Power & Battery, Failsafe, Blackbox,
 * Motors, OSD settings). Laid out like Betaflight Configurator; values come from `dump`, allowed
 * values and ranges from the FC itself (`get <name>`), so they always match the firmware.
 */
import { DiffEntry } from './diff';
import { PROTECTED_SETTINGS } from './policy';
import { SETTINGS } from './settings';

export interface TabField {
  name: string;
  label: string;
  help?: string;
}
export interface TabSection {
  title: string;
  note?: string;
  fields: TabField[];
}
export interface TabSpec {
  id: string;
  title: string;
  intro?: string;
  sections: TabSection[];
}

const f = (name: string, label: string, help?: string): TabField => ({ name, label, help });

export const TAB_SPECS: TabSpec[] = [
  {
    id: 'configuration',
    title: 'Configuration',
    sections: [
      {
        title: 'System configuration',
        fields: [
          f('pid_process_denom', 'PID loop frequency divider', '1 = same as gyro (8 kHz), 2 = 4 kHz. Your current setting is 2.'),
          f('gyro_to_use', 'Gyro to use'),
          f('acc_hardware', 'Accelerometer', 'Needed for Angle and Horizon modes. Leave AUTO.'),
          f('baro_hardware', 'Barometer'),
          f('mag_hardware', 'Magnetometer'),
        ],
      },
      {
        title: 'ESC / Motor features',
        fields: [
          f('motor_pwm_protocol', 'ESC/Motor protocol'),
          f('dshot_bidir', 'Bidirectional DShot (RPM telemetry)'),
          f('motor_poles', 'Motor poles', '14 for most 5" motors (12N14P).'),
          f('dshot_idle_value', 'Motor idle (x0.01 %)', '550 = 5.5 %.'),
          f('motor_kv', 'Motor KV'),
          f('yaw_motors_reversed', 'Motor direction is reversed (props out)'),
          f('motor_output_reordering', 'Motor order remap', 'Locked by your rules.'),
        ],
      },
      {
        title: 'Board and sensor alignment',
        fields: [f('align_board_roll', 'Roll degrees'), f('align_board_pitch', 'Pitch degrees'), f('align_board_yaw', 'Yaw degrees')],
      },
      {
        title: 'Arming',
        fields: [f('small_angle', 'Maximum arm angle (degrees)', 'Arming is blocked when tilted more than this.')],
      },
      {
        title: 'Personalization',
        fields: [f('craft_name', 'Craft name'), f('pilot_name', 'Pilot name')],
      },
    ],
  },
  {
    id: 'receiver',
    title: 'Receiver',
    sections: [
      {
        title: 'Receiver',
        note: 'ExpressLRS receivers use CRSF over a serial port (set on the Ports tab).',
        fields: [
          f('serialrx_provider', 'Serial receiver provider'),
          f('serialrx_inverted', 'Inverted signal'),
          f('serialrx_halfduplex', 'Half duplex'),
        ],
      },
      {
        title: 'RSSI',
        fields: [f('rssi_channel', 'RSSI channel (0 = off)'), f('rssi_src_frame_errors', 'RSSI from frame errors')],
      },
      {
        title: 'RC smoothing',
        fields: [
          f('rc_smoothing', 'RC smoothing'),
          f('rc_smoothing_auto_factor', 'Auto smoothness (setpoint)'),
          f('rc_smoothing_auto_factor_throttle', 'Auto smoothness (throttle)'),
          f('rc_smoothing_setpoint_cutoff', 'Setpoint cutoff (Hz, 0 = auto)'),
          f('rc_smoothing_feedforward_cutoff', 'Feedforward cutoff (Hz, 0 = auto)'),
          f('rc_smoothing_throttle_cutoff', 'Throttle cutoff (Hz, 0 = auto)'),
        ],
      },
      {
        title: 'Stick limits and deadband',
        fields: [
          f('deadband', 'Roll/Pitch deadband'),
          f('yaw_deadband', 'Yaw deadband'),
          f('mid_rc', 'Stick center'),
          f('min_check', 'Stick low threshold'),
          f('max_check', 'Stick high threshold'),
          f('rx_min_usec', 'Valid signal minimum (µs)'),
          f('rx_max_usec', 'Valid signal maximum (µs)'),
        ],
      },
    ],
  },
  {
    id: 'power',
    title: 'Power & Battery',
    sections: [
      {
        title: 'Battery',
        fields: [
          f('vbat_min_cell_voltage', 'Minimum cell voltage (x0.01 V)', '330 = 3.30 V per cell.'),
          f('vbat_warning_cell_voltage', 'Warning cell voltage (x0.01 V)'),
          f('vbat_max_cell_voltage', 'Maximum cell voltage (x0.01 V)'),
          f('vbat_full_cell_voltage', 'Full cell voltage (x0.01 V)'),
          f('bat_capacity', 'Capacity (mAh)', 'Your OVONIC pack is 1100 mAh.'),
          f('auto_profile_cell_count', 'Auto profile by cell count', 'Locked by your rules (picks the 6S/4S/5S PID profile).'),
        ],
      },
      {
        title: 'Voltage meter',
        fields: [f('battery_meter', 'Voltage meter source'), f('vbat_scale', 'Scale'), f('vbat_divider', 'Divider'), f('vbat_multiplier', 'Multiplier')],
      },
      {
        title: 'Current meter',
        fields: [f('current_meter', 'Current meter source'), f('ibata_scale', 'Scale'), f('ibata_offset', 'Offset')],
      },
    ],
  },
  {
    id: 'failsafe',
    title: 'Failsafe',
    sections: [
      {
        title: 'Stage 1 (signal lost)',
        fields: [f('failsafe_delay', 'Guard time (x0.1 s)', 'How long to wait before stage 2.'), f('failsafe_recovery_delay', 'Recovery delay (x0.1 s)')],
      },
      {
        title: 'Stage 2',
        fields: [
          f('failsafe_procedure', 'Procedure', 'DROP stops the motors (safest for a park quad). LAND lowers throttle. GPS-RESCUE needs a GPS.'),
          f('failsafe_throttle', 'Landing throttle'),
          f('failsafe_off_delay', 'Landing time before motors stop (x0.1 s)'),
          f('failsafe_throttle_low_delay', 'Throttle low delay (x0.1 s)'),
          f('failsafe_switch_mode', 'Failsafe switch action'),
        ],
      },
    ],
  },
  {
    id: 'blackbox',
    title: 'Blackbox',
    sections: [
      {
        title: 'Blackbox configuration',
        fields: [
          f('blackbox_device', 'Logging device'),
          f('blackbox_sample_rate', 'Logging rate', '1/4 works well on your SD card (1/2 dropped data before).'),
          f('blackbox_mode', 'Logging mode'),
          f('debug_mode', 'Debug mode', 'GYRO_SCALED is what your log analysis uses.'),
          f('blackbox_high_resolution', 'High resolution'),
        ],
      },
      {
        title: 'Logged fields',
        note: 'ON here means the field is left OUT of the log.',
        fields: ['pids', 'rc', 'setpoint', 'bat', 'mag', 'alt', 'rssi', 'gyro', 'gyrounfilt', 'acc', 'debug', 'motors', 'rpm', 'gps'].map((x) => f(`blackbox_disable_${x}`, `Leave out ${x}`)),
      },
    ],
  },
  {
    id: 'motors',
    title: 'Motors',
    intro: 'Motor test (spinning motors from the app) is switched off for now, as you asked. Settings here only change how the FC drives the ESCs.',
    sections: [
      {
        title: 'Mixer and output',
        fields: [
          f('motor_pwm_protocol', 'ESC/Motor protocol'),
          f('dshot_bidir', 'Bidirectional DShot'),
          f('dshot_idle_value', 'Motor idle (x0.01 %)'),
          f('yaw_motors_reversed', 'Props out (reversed)'),
          f('motor_output_limit', 'Motor output limit (%)', 'Locked by your rules.'),
          f('motor_output_reordering', 'Motor order remap', 'Locked by your rules.'),
        ],
      },
      {
        title: 'Throttle',
        fields: [f('throttle_limit_type', 'Throttle limit type'), f('throttle_limit_percent', 'Throttle limit (%)')],
      },
    ],
  },
  {
    id: 'osdsettings',
    title: 'OSD',
    sections: [
      {
        title: 'Video and units',
        fields: [f('vcd_video_system', 'Video format'), f('osd_units', 'Units'), f('osd_displayport_device', 'OSD device')],
      },
      {
        title: 'Alarms',
        fields: [f('osd_rssi_alarm', 'RSSI alarm (%)'), f('osd_cap_alarm', 'Capacity alarm (mAh)'), f('osd_alt_alarm', 'Altitude alarm (m)')],
      },
    ],
  },
];

export const ALL_TAB_SETTINGS: string[] = [...new Set(TAB_SPECS.flatMap((t) => t.sections.flatMap((s) => s.fields.map((x) => x.name))))];

/** What `get <name>` tells us about a setting. */
export interface SettingMeta {
  value?: string;
  options?: string[];
  min?: number;
  max?: number;
  string?: { min: number; max: number };
  array?: number;
  locked: boolean;
  scope?: string;
}

/**
 * Parse `get <name>` output. `get` matches by substring, so the output can hold several settings;
 * each block starts with "name = value".
 */
export function parseGet(text: string): Record<string, SettingMeta> {
  const out: Record<string, SettingMeta> = {};
  let cur: SettingMeta | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(/^([a-z0-9_]+)\s*=\s*(.*)$/);
    if (head) {
      cur = { value: head[2].trim(), locked: isLockedSetting(head[1]), scope: SETTINGS[head[1]]?.scope };
      out[head[1]] = cur;
      continue;
    }
    if (!cur) continue;
    const vals = line.match(/^Allowed values:\s*(.*)$/i);
    if (vals) cur.options = vals[1].split(',').map((v) => v.trim()).filter(Boolean);
    const range = line.match(/^Allowed range:\s*(-?\d+)\s*-\s*(-?\d+)/i);
    if (range) {
      cur.min = Number(range[1]);
      cur.max = Number(range[2]);
    }
    const str = line.match(/^String length:\s*(\d+)\s*-\s*(\d+)/i);
    if (str) cur.string = { min: Number(str[1]), max: Number(str[2]) };
    const arr = line.match(/^Array length:\s*(\d+)/i);
    if (arr) cur.array = Number(arr[1]);
  }
  return out;
}

export function isLockedSetting(name: string): boolean {
  return (PROTECTED_SETTINGS as readonly string[]).includes(name);
}

/** Map of setting name -> value from dump entries. */
export function settingValues(entries: DiffEntry[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of entries) if (e.line.startsWith('set ')) out[e.key] = e.value;
  return out;
}

/** Check one edited value against what the FC told us. Returns the `set` line or an error. */
export function checkEdit(name: string, value: string, meta: SettingMeta | undefined, activeProfile: number): { line?: string; error?: string } {
  const v = value.trim();
  if (isLockedSetting(name)) return { error: `${name} is locked by your rules.` };
  const scope = meta?.scope ?? SETTINGS[name]?.scope;
  if (!SETTINGS[name]) return { error: `${name} is not a Betaflight 4.5 setting.` };
  if (scope === 'profile' && activeProfile !== 0) return { error: `${name} is in the PID profile, and only profile 0 (6S) may be changed. Profile ${activeProfile} is active.` };
  if (meta?.array) return { error: `${name} is a list; change it in the CLI tab.` };
  if (meta?.options) {
    const up = v.toUpperCase();
    const hit = meta.options.find((o) => o.toUpperCase() === up);
    if (!hit) return { error: `${name} must be one of ${meta.options.join(', ')}.` };
    return { line: `set ${name} = ${hit}` };
  }
  if (meta?.string || SETTINGS[name]?.type === 'STRING') {
    const max = meta?.string?.max ?? 16;
    if (v.length > max) return { error: `${name} can be at most ${max} characters.` };
    if (/[\r\n]/.test(v)) return { error: `${name} can't contain line breaks.` };
    return { line: `set ${name} = ${v}` };
  }
  if (!/^-?\d+$/.test(v)) return { error: `${name} must be a whole number.` };
  const n = Number(v);
  const min = meta?.min ?? SETTINGS[name]?.min;
  const max = meta?.max ?? SETTINGS[name]?.max;
  if (min !== undefined && n < min) return { error: `${name} can't be lower than ${min}.` };
  if (max !== undefined && n > max) return { error: `${name} can't be higher than ${max}.` };
  return { line: `set ${name} = ${n}` };
}

// ---------------- Features (Configuration tab) ----------------

/** Parse `feature` output: "Enabled: A B C" and "Available: ..." (4.5 prints both lists). */
export function parseFeatures(text: string): { enabled: string[]; available: string[] } {
  const en = text.match(/Enabled:[ \t]*(.*)/i);
  const av = text.match(/Available:[ \t]*(.*)/i);
  const split = (s?: string) => (s ? s.trim().split(/\s+/).filter(Boolean) : []);
  return { enabled: split(en?.[1]), available: split(av?.[1]) };
}

/** Features the Configuration tab offers to toggle (others stay as they are). */
export const FEATURE_LABELS: Record<string, string> = {
  AIRMODE: 'Air mode always on',
  ANTI_GRAVITY: 'Anti gravity',
  DYNAMIC_FILTER: 'Dynamic filter',
  TELEMETRY: 'Telemetry',
  OSD: 'OSD',
  RX_SERIAL: 'Serial receiver',
  SOFTSERIAL: 'Soft serial',
  LED_STRIP: 'LED strip',
  ESC_SENSOR: 'ESC sensor (telemetry wire)',
  GPS: 'GPS',
  MOTOR_STOP: "Don't spin motors when armed",
  RSSI_ADC: 'RSSI from ADC pin',
  INFLIGHT_ACC_CAL: 'In-flight accelerometer calibration',
  RX_PPM: 'PPM receiver',
  RX_PARALLEL_PWM: 'Parallel PWM receiver',
  RX_MSP: 'MSP receiver',
  RX_SPI: 'SPI receiver',
  RANGEFINDER: 'Rangefinder',
  CHANNEL_FORWARDING: 'Channel forwarding',
  TRANSPONDER: 'Transponder',
  '3D': '3D mode',
  DISPLAY: 'Display',
  SERVO_TILT: 'Servo tilt',
};
