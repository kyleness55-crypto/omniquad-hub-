/**
 * Kyle's fixed rules, enforced in code. Every CLI command the app (or Claude) wants to send goes
 * through checkCommand() first.
 */

/** Settings the app must never change. */
export const PROTECTED_SETTINGS = ['motor_output_limit', 'motor_output_reordering', 'auto_profile_cell_count'] as const;

/** AUX channel index used by Kyle's camera-control modes (0 = AUX1, so 2 = AUX3). */
export const PROTECTED_AUX_CHANNEL = 2;

/** The only PID profile the app may tune (profile 0 = 6S). */
export const TUNABLE_PROFILE = 0;

/** Commands that are safe to run any time (they only read). */
const READ_ONLY = new Set([
  'version', 'status', 'tasks', 'diff', 'dump', 'get', 'help', 'sd_info', 'dshot_telemetry_info',
  'rc_smoothing_info', 'vtx_info', 'mcu_id', 'board_name', 'manufacturer_id', 'batch',
]);

/** Commands that need Kyle's explicit confirm click. */
const NEEDS_CONFIRM = new Set(['save', 'msc', 'motor']);

/** Commands the app never sends in version 1. */
const BLOCKED = new Set(['defaults', 'bl', 'dfu', 'escprog', 'dshotprog', 'flash_erase', 'flash_write', 'serialpassthrough', 'gpspassthrough']);

export interface PolicyContext {
  /** Currently selected PID profile on the FC. */
  activeProfile: number;
  /** Names of settings that belong to a PID profile (PROFILE_VALUE in the firmware table). */
  profileSettings: ReadonlySet<string>;
  /** True when the app is in read-only mode (unsupported firmware). */
  readOnly: boolean;
}

export type PolicyResult =
  | { verdict: 'allow' }
  | { verdict: 'confirm'; reason: string }
  | { verdict: 'deny'; reason: string };

export function checkCommand(line: string, ctx: PolicyContext): PolicyResult {
  const trimmed = line.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return { verdict: 'allow' };
  const [cmdRaw, ...rest] = trimmed.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();

  if (BLOCKED.has(cmd)) return { verdict: 'deny', reason: `"${cmd}" is not allowed in OmniQuad Hub.` };
  if (READ_ONLY.has(cmd)) return { verdict: 'allow' };
  if (cmd === 'exit') return { verdict: 'allow' }; // reboots and discards unsaved changes
  if (ctx.readOnly) return { verdict: 'deny', reason: 'The app is in read-only mode for this firmware version.' };
  if (NEEDS_CONFIRM.has(cmd)) {
    if (cmd === 'motor' && rest.length < 2) return { verdict: 'allow' }; // "motor <i>" only reads
    return { verdict: 'confirm', reason: confirmReason(cmd) };
  }

  if (cmd === 'set') {
    const m = trimmed.match(/^set\s+([a-z0-9_]+)\s*=?\s*(.*)$/i);
    if (!m) return { verdict: 'allow' }; // "set" alone or "set name" just prints
    const name = m[1].toLowerCase();
    if (m[2].trim() === '') return { verdict: 'allow' };
    if ((PROTECTED_SETTINGS as readonly string[]).includes(name)) {
      return { verdict: 'deny', reason: `${name} is locked by your rules and can't be changed.` };
    }
    if (ctx.profileSettings.has(name) && ctx.activeProfile !== TUNABLE_PROFILE) {
      return {
        verdict: 'deny',
        reason: `${name} belongs to the PID profile, and only profile ${TUNABLE_PROFILE} (6S) may be tuned. Profile ${ctx.activeProfile} is active.`,
      };
    }
    return { verdict: 'allow' };
  }

  if (cmd === 'aux') {
    // aux <slot> <modeId> <auxChannel> <start> <end> <logic> <linkedTo>
    if (rest.length < 3) return { verdict: 'allow' };
    if (Number(rest[2]) === PROTECTED_AUX_CHANNEL) {
      return { verdict: 'deny', reason: 'AUX3 camera-control modes are locked by your rules.' };
    }
    return { verdict: 'confirm', reason: 'Changing modes affects arming and flight modes.' };
  }

  if (cmd === 'profile' || cmd === 'rateprofile') {
    return { verdict: 'allow' }; // switching profile in RAM is harmless; tuning checks the active profile
  }

  return { verdict: 'confirm', reason: `"${cmd}" changes the FC configuration.` };
}

/**
 * Check an aux line against the FC's current aux table: a slot that currently sits on AUX3
 * may not be overwritten either.
 */
export function checkAuxAgainstCurrent(line: string, auxSlotsOnAux3: ReadonlySet<number>): PolicyResult {
  const m = line.trim().match(/^aux\s+(\d+)/i);
  if (m && auxSlotsOnAux3.has(Number(m[1]))) {
    return { verdict: 'deny', reason: `Mode slot ${m[1]} is one of your AUX3 camera-control modes and is locked.` };
  }
  return { verdict: 'allow' };
}

function confirmReason(cmd: string): string {
  switch (cmd) {
    case 'save':
      return 'Save writes your changes to the FC and reboots it.';
    case 'msc':
      return 'This reboots the FC as a USB drive so Windows can read the SD card. Unplug USB to return.';
    case 'motor':
      return 'This spins a motor. Take the props off first.';
    default:
      return `"${cmd}" needs your OK.`;
  }
}
