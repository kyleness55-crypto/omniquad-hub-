/**
 * PID Tuning tab: which settings it shows (laid out like Betaflight Configurator's PID Tuning tab),
 * reading them from `dump` output, and turning edits into checked `set` lines.
 */
import { parseDiff } from './diff';
import { isProtectedSetting } from './quadprofile';
import { SETTINGS, checkRange } from './settings';

/** Allowed values for the lookup settings the tab shows (Betaflight 4.5 tables). */
export const LOOKUPS: Record<string, string[]> = {
  TABLE_OFF_ON: ['OFF', 'ON'],
  TABLE_SIMPLIFIED_TUNING_PIDS_MODE: ['OFF', 'RP', 'RPY'],
  TABLE_RATES_TYPE: ['BETAFLIGHT', 'RACEFLIGHT', 'KISS', 'ACTUAL', 'QUICK'],
  TABLE_ITERM_RELAX: ['OFF', 'RP', 'RPY', 'RP_INC', 'RPY_INC'],
  TABLE_ITERM_RELAX_TYPE: ['GYRO', 'SETPOINT'],
  TABLE_FEEDFORWARD_AVERAGING: ['OFF', '2_POINT', '3_POINT', '4_POINT'],
  TABLE_TPA_MODE: ['PD', 'D'],
  TABLE_DTERM_LPF_TYPE: ['PT1', 'BIQUAD', 'PT2', 'PT3'],
  TABLE_GYRO_LPF_TYPE: ['PT1', 'BIQUAD', 'PT2', 'PT3'],
};

export interface Field {
  name: string;
  label: string;
  help?: string;
}

export interface Section {
  id: string;
  title: string;
  /** 'pid' sections live in the PID profile, 'rates' in the rate profile, 'filters' are mostly global. */
  tab: 'pid' | 'rates' | 'filters';
  fields: Field[];
  note?: string;
}

const axes = ['roll', 'pitch', 'yaw'] as const;
/** PID table columns, same order as Configurator. */
export const PID_COLUMNS = [
  { key: 'p', label: 'Proportional' },
  { key: 'i', label: 'Integral' },
  { key: 'd_min', label: 'D Min' },
  { key: 'd', label: 'Derivative' },
  { key: 'f', label: 'Feedforward' },
] as const;
export const PID_TABLE: string[][] = axes.map((a) => PID_COLUMNS.map((c) => `${c.key}_${a}`));

export const SECTIONS: Section[] = [
  {
    id: 'sliders',
    tab: 'pid',
    title: 'PID sliders',
    note: 'Like Configurator: moving a slider recalculates the PID numbers above when you apply.',
    fields: [
      { name: 'simplified_pids_mode', label: 'Slider mode', help: 'OFF = edit PID numbers directly. RP / RPY = sliders drive roll+pitch (and yaw).' },
      { name: 'simplified_master_multiplier', label: 'Master multiplier' },
      { name: 'simplified_pi_gain', label: 'PI gain (tracking)' },
      { name: 'simplified_i_gain', label: 'I gain (drift / wobble)' },
      { name: 'simplified_d_gain', label: 'Damping (D gain)' },
      { name: 'simplified_dmax_gain', label: 'Dynamic damping (D Max)' },
      { name: 'simplified_feedforward_gain', label: 'Stick response (FF)' },
      { name: 'simplified_pitch_d_gain', label: 'Pitch damping' },
      { name: 'simplified_pitch_pi_gain', label: 'Pitch tracking' },
    ],
  },
  {
    id: 'feedforward',
    tab: 'pid',
    title: 'Feedforward',
    fields: [
      { name: 'feedforward_transition', label: 'Transition' },
      { name: 'feedforward_averaging', label: 'Averaging' },
      { name: 'feedforward_smooth_factor', label: 'Smoothness' },
      { name: 'feedforward_jitter_factor', label: 'Jitter reduction' },
      { name: 'feedforward_boost', label: 'Boost' },
      { name: 'feedforward_max_rate_limit', label: 'Max rate limit' },
    ],
  },
  {
    id: 'other',
    tab: 'pid',
    title: 'PID controller settings',
    fields: [
      { name: 'anti_gravity_gain', label: 'Anti gravity gain' },
      { name: 'iterm_relax', label: 'I term relax' },
      { name: 'iterm_relax_type', label: 'I term relax type' },
      { name: 'iterm_relax_cutoff', label: 'I term relax cutoff' },
      { name: 'tpa_mode', label: 'TPA mode' },
      { name: 'tpa_rate', label: 'TPA rate (%)' },
      { name: 'tpa_breakpoint', label: 'TPA breakpoint' },
      { name: 'throttle_boost', label: 'Throttle boost' },
      { name: 'dyn_idle_min_rpm', label: 'Dynamic idle (x100 rpm)' },
      { name: 'vbat_sag_compensation', label: 'Battery sag compensation (%)' },
      { name: 'motor_output_limit', label: 'Motor output limit (%)', help: 'Locked by your rules.' },
    ],
  },
  {
    id: 'angle',
    tab: 'pid',
    title: 'Angle & Horizon (self-level)',
    note: 'Part of the PID profile. These only matter in Angle and Horizon modes. Betaflight 4.5 defaults are shown in each line. Acro Trainer is turned on with a switch in the Modes tab.',
    fields: [
      { name: 'angle_limit', label: 'Max tilt in Angle (degrees)', help: 'How far the quad leans at full stick. More tilt = faster forward flight. Default 60.' },
      { name: 'angle_p_gain', label: 'Self-level strength', help: 'How hard it pulls back to level. Too high wobbles, too low feels lazy. Default 50.' },
      { name: 'angle_feedforward', label: 'Angle stick response', help: 'How quickly the quad follows your stick in Angle. Default 50.' },
      { name: 'angle_feedforward_smoothing_ms', label: 'Angle stick smoothing (ms)', help: 'Smooths the stick response. Higher = softer. Default 80.' },
      { name: 'angle_earth_ref', label: 'Coordinated turns (%)', help: 'Yaw follows the horizon when banked, like a plane. 0 = off. Default 100.' },
      { name: 'horizon_level_strength', label: 'Horizon self-level strength', help: 'How strongly Horizon pulls back to level near center stick. Default 75.' },
      { name: 'horizon_limit_sticks', label: 'Horizon stick point for flips (%)', help: 'Stick deflection where self-level fades out and it flips like acro. Default 75.' },
      { name: 'horizon_limit_degrees', label: 'Horizon tilt where leveling stops (degrees)', help: 'Past this angle Horizon stops leveling. Default 135.' },
      { name: 'horizon_ignore_sticks', label: 'Horizon uses tilt only', help: 'ON = only the tilt angle decides leveling, not the stick. Default OFF.' },
      { name: 'horizon_delay_ms', label: 'Horizon level-back delay (ms)', help: 'How gently leveling comes back after a flip. Default 500.' },
      { name: 'acro_trainer_angle_limit', label: 'Acro Trainer max tilt (degrees)', help: 'Acro mode, but it will not lean past this angle. A good step from Angle to acro. Default 20.' },
    ],
  },
  {
    id: 'level-global',
    tab: 'pid',
    title: 'Level trim and arming angle',
    note: 'Global: these apply to every PID profile. Run the accelerometer calibration on the Setup tab (quad flat and still) before trimming.',
    fields: [
      { name: 'acc_trim_pitch', label: 'Level trim, pitch', help: 'If the quad drifts forward or back in Angle after calibrating, nudge this a few steps. Default 0.' },
      { name: 'acc_trim_roll', label: 'Level trim, roll', help: 'If the quad drifts left or right in Angle after calibrating, nudge this a few steps. Default 0.' },
      { name: 'small_angle', label: 'Max tilt to arm (degrees)', help: 'The quad will not arm if tilted more than this. Default 25.' },
    ],
  },
  {
    id: 'rates',
    tab: 'rates',
    title: 'Rates',
    note: 'Rates are shared by all batteries (rate profile).',
    fields: [
      { name: 'rates_type', label: 'Rates type' },
      ...axes.flatMap((a) => [
        { name: `${a}_rc_rate`, label: `${cap(a)} RC rate / center sensitivity` },
        { name: `${a}_srate`, label: `${cap(a)} super rate / max rate` },
        { name: `${a}_expo`, label: `${cap(a)} expo` },
      ]),
      ...axes.map((a) => ({ name: `${a}_rate_limit`, label: `${cap(a)} rate limit (deg/s)` })),
      { name: 'quickrates_rc_expo', label: 'Quick rates: expo on RC command' },
      { name: 'thr_mid', label: 'Throttle MID' },
      { name: 'thr_expo', label: 'Throttle EXPO' },
    ],
  },
  {
    id: 'gyro-filters',
    tab: 'filters',
    title: 'Gyro filters',
    note: 'Global: these apply to every battery profile.',
    fields: [
      { name: 'simplified_gyro_filter', label: 'Gyro filter slider' },
      { name: 'simplified_gyro_filter_multiplier', label: 'Gyro filter multiplier' },
      { name: 'gyro_lpf1_type', label: 'Gyro lowpass 1 type' },
      { name: 'gyro_lpf1_static_hz', label: 'Gyro lowpass 1 static (Hz, 0 = off)' },
      { name: 'gyro_lpf1_dyn_min_hz', label: 'Gyro lowpass 1 dynamic min (Hz)' },
      { name: 'gyro_lpf1_dyn_max_hz', label: 'Gyro lowpass 1 dynamic max (Hz)' },
      { name: 'gyro_lpf2_static_hz', label: 'Gyro lowpass 2 (Hz, 0 = off)' },
    ],
  },
  {
    id: 'dterm-filters',
    tab: 'filters',
    title: 'D term filters',
    note: 'Part of the PID profile.',
    fields: [
      { name: 'simplified_dterm_filter', label: 'D term filter slider' },
      { name: 'simplified_dterm_filter_multiplier', label: 'D term filter multiplier' },
      { name: 'dterm_lpf1_type', label: 'D term lowpass 1 type' },
      { name: 'dterm_lpf1_dyn_min_hz', label: 'D term lowpass 1 dynamic min (Hz)' },
      { name: 'dterm_lpf1_dyn_max_hz', label: 'D term lowpass 1 dynamic max (Hz)' },
      { name: 'dterm_lpf2_static_hz', label: 'D term lowpass 2 (Hz, 0 = off)' },
    ],
  },
  {
    id: 'notch',
    tab: 'filters',
    title: 'Dynamic notch and RPM filter',
    fields: [
      { name: 'dyn_notch_count', label: 'Dynamic notch count' },
      { name: 'dyn_notch_q', label: 'Dynamic notch Q' },
      { name: 'dyn_notch_min_hz', label: 'Dynamic notch min (Hz)' },
      { name: 'dyn_notch_max_hz', label: 'Dynamic notch max (Hz)' },
      { name: 'dshot_bidir', label: 'Bidirectional DShot (needed for RPM filter)' },
      { name: 'rpm_filter_harmonics', label: 'RPM filter harmonics' },
      { name: 'rpm_filter_q', label: 'RPM filter Q' },
      { name: 'rpm_filter_min_hz', label: 'RPM filter min (Hz)' },
      { name: 'rpm_filter_weights', label: 'RPM filter weights (harmonic 1, 2, 3 in %)' },
      { name: 'rpm_filter_fade_range_hz', label: 'RPM filter fade range (Hz)' },
      { name: 'rpm_filter_lpf_hz', label: 'RPM filter smoothing (Hz)' },
    ],
  },
];

function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}

/** Every setting the tab shows. */
export const TUNING_SETTINGS: string[] = [...PID_TABLE.flat(), ...SECTIONS.flatMap((s) => s.fields.map((f) => f.name))];

/** Options for a select, or undefined for a number box. */
export function optionsFor(name: string): string[] | undefined {
  const lk = SETTINGS[name]?.lookup;
  return lk ? LOOKUPS[lk] : undefined;
}

export function isLocked(name: string): boolean {
  return isProtectedSetting(name);
}

/** Values of the tab's settings from `dump master`, `dump profile` and `dump rates` output. */
export function valuesFromDumps(...dumps: string[]): Record<string, string> {
  const want = new Set(TUNING_SETTINGS);
  const out: Record<string, string> = {};
  for (const d of dumps) for (const e of parseDiff(d).entries) if (want.has(e.key)) out[e.key] = e.value;
  return out;
}

export interface EditCheck {
  lines: string[];
  errors: string[];
  /** True when a slider changed, so `simplified_tuning apply` must follow to recalculate PIDs/filters. */
  needsSliderApply: boolean;
}

/** Turn edited values into `set` lines, checking locks, profile, ranges and allowed options. */
export function editsToLines(current: Record<string, string>, edited: Record<string, string>, activeProfile: number): EditCheck {
  const lines: string[] = [];
  const errors: string[] = [];
  let needsSliderApply = false;
  for (const [name, rawValue] of Object.entries(edited)) {
    const value = String(rawValue).trim();
    if (current[name] === value) continue;
    if (!TUNING_SETTINGS.includes(name)) {
      errors.push(`${name} isn't on this tab.`);
      continue;
    }
    if (isLocked(name)) {
      errors.push(`${name} is locked by your rules.`);
      continue;
    }
    const opts = optionsFor(name);
    if (opts) {
      if (!opts.includes(value.toUpperCase())) {
        errors.push(`${name} must be one of ${opts.join(', ')}.`);
        continue;
      }
    } else if (ARRAY_SETTINGS.has(name)) {
      const parts = value.split(',').map((x) => x.trim());
      if (parts.length !== 3 || parts.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 100)) {
        errors.push(`${name} must be three numbers from 0 to 100, like 100,0,80.`);
        continue;
      }
      lines.push(`set ${name} = ${parts.join(',')}`);
      continue;
    } else {
      if (!/^-?\d+$/.test(value)) {
        errors.push(`${name} must be a whole number.`);
        continue;
      }
      const err = checkRange(name, Number(value));
      if (err) {
        errors.push(err);
        continue;
      }
    }
    lines.push(`set ${name} = ${opts ? value.toUpperCase() : value}`);
    if (name.startsWith('simplified_') && name !== 'simplified_pids_mode') needsSliderApply = true;
    if (name === 'simplified_pids_mode' && value.toUpperCase() !== 'OFF') needsSliderApply = true;
  }
  return { lines, errors, needsSliderApply };
}

/** Degrees per second for ACTUAL rates: center sensitivity = rc_rate x 10, max rate = srate x 10. */
export function actualRates(v: Record<string, string>, axis: 'roll' | 'pitch' | 'yaw'): { centerDps: number; maxDps: number; expo: number } | undefined {
  if ((v.rates_type ?? '').toUpperCase() !== 'ACTUAL') return undefined;
  const rc = Number(v[`${axis}_rc_rate`]);
  const sr = Number(v[`${axis}_srate`]);
  const ex = Number(v[`${axis}_expo`]);
  if ([rc, sr, ex].some(Number.isNaN)) return undefined;
  return { centerDps: rc * 10, maxDps: sr * 10, expo: ex / 100 };
}

/** Settings that hold a comma list (edited as text). */
export const ARRAY_SETTINGS: ReadonlySet<string> = new Set(['rpm_filter_weights']);

export interface PropFilterSuggestion {
  blades: number;
  values: Record<string, string>;
  why: string[];
}

/**
 * RPM filter weighting by prop blade count (Betaflight 4.5 rpm_filter_weights: how hard each of the
 * three motor harmonics is filtered). Tri-blades put very little noise on the 2nd harmonic, so it
 * can be switched off (less filter delay) while the 3rd stays strong.
 */
export function propFilterSuggestion(blades: number): PropFilterSuggestion {
  if (blades === 3)
    return {
      blades,
      values: { rpm_filter_harmonics: '3', rpm_filter_weights: '100,0,80' },
      why: [
        'Tri-blade props make strong noise at the motor frequency (harmonic 1) and at 3x it (harmonic 3), but very little at 2x.',
        'Weights 100,0,80: full filtering on harmonic 1, none on harmonic 2, 80% on harmonic 3. Less filtering where there is no noise means less delay, so the quad feels a little sharper.',
        'Keeps all 3 harmonics on (rpm_filter_harmonics 3) so harmonic 3 is still filtered.',
      ],
    };
  return {
    blades,
    values: { rpm_filter_harmonics: '3', rpm_filter_weights: '100,100,100' },
    why: ['Betaflight default: all three harmonics filtered fully. Right for 2-blade props, and the safe choice when unsure.'],
  };
}
