/**
 * Generic Betaflight settings tabs (Configuration, Receiver, Power & Battery, Failsafe, Blackbox,
 * Motors, OSD settings). Laid out like Betaflight Configurator; values come from `dump`, allowed
 * values and ranges from the FC itself (`get <name>`), so they always match the firmware.
 */
import { DiffEntry } from './diff';
import { isProtectedSetting } from './quadprofile';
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
        fields: [f('craft_name', 'Craft name'), f('pilot_name', 'Pilot name'), f('profile_name', 'PID profile name', 'Name of the PID profile in use now (max 8 characters).'), f('rateprofile_name', 'Rate profile name', 'Name of the rate profile in use now (max 8 characters).')],
      },
      {
        title: 'Beeper',
        fields: [f('beeper_dshot_beacon_tone', 'DShot beacon tone (1-5)', 'Pitch of the motor beeps used as a lost-quad beacon.'), f('beeper_frequency', 'Beeper frequency (Hz, 0 = default)')],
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
          f('bat_capacity', 'Capacity (mAh)', 'Your pack size, printed on the battery. Used for the mAh-used warning.'),
          f('auto_profile_cell_count', 'Auto profile by cell count', 'The FC picks this PID profile when a battery with this many cells is plugged in (0 = stay on the current profile).'),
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
    intro: 'Motor test is at the bottom, with safety locks: props off, battery in, throttle capped at 35 %. It stops by itself if you leave this tab or unplug.',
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
        fields: [f('osd_rssi_alarm', 'RSSI alarm (%)'), f('osd_cap_alarm', 'Capacity alarm (mAh)'), f('osd_alt_alarm', 'Altitude alarm (m)'), f('osd_link_quality_alarm', 'Link quality alarm (%)'), f('osd_rssi_dbm_alarm', 'RSSI dBm alarm'), f('osd_core_temp_alarm', 'FC temperature alarm (°C)'), f('osd_esc_temp_alarm', 'ESC temperature alarm (°C)'), f('osd_esc_rpm_alarm', 'ESC RPM alarm (-1 = off)'), f('osd_esc_current_alarm', 'ESC current alarm (A, -1 = off)')],
      },
      {
        title: 'More OSD options',
        fields: [f('osd_logo_on_arming', 'Show logo when arming'), f('osd_logo_on_arming_duration', 'Logo time (tenths of a second)'), f('osd_craftname_msgs', 'Show messages in craft name'), f('osd_stat_avg_cell_value', 'Show average cell voltage in stats'), f('osd_profile', 'OSD profile in use'), f('osd_profile_1_name', 'OSD profile 1 name'), f('osd_profile_2_name', 'OSD profile 2 name'), f('osd_profile_3_name', 'OSD profile 3 name')],
      },
    ],
  },
  {
    id: 'vtx',
    title: 'Video Transmitter',
    intro: 'For a VTX the FC controls (SmartAudio, Tramp or MSP). Band, channel and power below are what the FC asks the VTX for; a power switch set up below can still change power in flight.',
    sections: [
      {
        title: 'Other VTX settings',
        fields: [
          f('vtx_freq', 'Frequency (MHz)', 'Only used when band is 0 (frequency mode).'),
          f('vtx_pit_mode_freq', 'Pit mode frequency (MHz)'),
          f('vtx_low_power_disarm', 'Low power while disarmed'),
          f('vtx_halfduplex', 'Half duplex'),
          f('vtx_softserial_alt', 'Soft serial alternate'),
        ],
      },
    ],
  },
  {
    id: 'gps',
    title: 'GPS',
    intro: "Your quad has no GPS right now. To add one: wire it to a free UART, set that port to GPS on the Ports tab, and turn on the GPS feature on the Configuration tab.",
    sections: [
      {
        title: 'GPS',
        fields: [
          f('gps_provider', 'Protocol'),
          f('gps_auto_config', 'Auto config'),
          f('gps_auto_baud', 'Auto baud'),
          f('gps_sbas_mode', 'Ground assistance (SBAS)'),
          f('gps_ublox_use_galileo', 'Use Galileo'),
          f('gps_ublox_flight_model', 'Flight model (u-blox)'),
          f('gps_update_rate_hz', 'Update rate (Hz)'),
          f('gps_set_home_point_once', 'Set home point once'),
          f('gps_use_3d_speed', '3D speed'),
        ],
      },
      {
        title: 'GPS Rescue (Failsafe)',
        note: 'Only used if the failsafe procedure is set to GPS Rescue.',
        fields: [
          f('gps_rescue_min_sats', 'Minimum satellites'),
          f('gps_rescue_return_alt', 'Return altitude (m)'),
          f('gps_rescue_ground_speed', 'Ground speed (cm/s)'),
          f('gps_rescue_allow_arming_without_fix', 'Allow arming without fix'),
          f('gps_rescue_sanity_checks', 'Sanity checks'),
        ],
      },
    ],
  },
  {
    id: 'ledstrip',
    title: 'LED Strip',
    intro: 'Your quad has no LED strip right now. To use one: wire it to the FC LED pad, turn on LED_STRIP on the Configuration tab, then lay out the LEDs below.',
    sections: [
      {
        title: 'LED strip settings',
        fields: [
          f('ledstrip_profile', 'Profile'),
          f('ledstrip_brightness', 'Brightness (%)'),
          f('ledstrip_race_color', 'Race color'),
          f('ledstrip_beacon_color', 'Beacon color'),
          f('ledstrip_beacon_period_ms', 'Beacon period (ms)'),
          f('ledstrip_beacon_percent', 'Beacon on-time (%)'),
          f('ledstrip_beacon_armed_only', 'Beacon only when armed'),
          f('ledstrip_visual_beeper', 'Flash with the beeper'),
          f('ledstrip_visual_beeper_color', 'Beeper flash color'),
          f('ledstrip_grb_rgb', 'Color order'),
        ],
      },
    ],
  },
];

export const ALL_TAB_SETTINGS: string[] = [...new Set([...TAB_SPECS.flatMap((t) => t.sections.flatMap((s) => s.fields.map((x) => x.name))), 'vtx_band', 'vtx_channel', 'vtx_power', 'osd_warn_bitmask', 'osd_stat_bitmask', 'osd_tim1', 'osd_tim2'])];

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
  return isProtectedSetting(name);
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
  if (meta?.array) {
    // Lists are comma separated, e.g. "2,3,0,1". Same length as now; each number in range.
    const parts = v.split(/\s*,\s*/);
    if (parts.length !== meta.array) return { error: `${name} needs ${meta.array} numbers separated by commas.` };
    if (parts.some((x) => !/^-?\d+$/.test(x))) return { error: `${name} must be whole numbers separated by commas.` };
    const nums = parts.map(Number);
    const lo = meta.min ?? SETTINGS[name]?.min;
    const hi = meta.max ?? SETTINGS[name]?.max;
    if (lo !== undefined && nums.some((x) => x < lo)) return { error: `${name}: each number must be at least ${lo}.` };
    if (hi !== undefined && nums.some((x) => x > hi)) return { error: `${name}: each number must be at most ${hi}.` };
    return { line: `set ${name} = ${nums.join(',')}` };
  }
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
