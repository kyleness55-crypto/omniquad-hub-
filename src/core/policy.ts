/**
 * The app's command rules, enforced in code. Generic safety rules apply to everyone; personal locks
 * come from the My quad profile. Every CLI command the app (or Claude) wants to send goes
 * through checkCommand() first.
 */

import { isProtectedAux, isProtectedSetting, protectedAuxText, quadProfile } from './quadprofile';

/** The locked settings and switch channels come from the "My quad" profile (quadprofile.ts). */
export { isProtectedAux, isProtectedSetting, protectedSettings } from './quadprofile';

/** Commands that are safe to run any time (they only read). */
const READ_ONLY = new Set([
  'version', 'status', 'tasks', 'diff', 'dump', 'get', 'help', 'sd_info', 'dshot_telemetry_info',
  'rc_smoothing_info', 'vtx_info', 'mcu_id', 'board_name', 'manufacturer_id', 'batch',
]);

/** Commands that need an explicit confirm click. */
const NEEDS_CONFIRM = new Set(['save', 'msc', 'motor', 'defaults']);

/** Commands that bypass the app's flashing and ESC flows (use the Firmware Flasher or ESC tab). */
const BLOCKED = new Set(['bl', 'dfu', 'escprog', 'dshotprog', 'flash_erase', 'flash_write', 'serialpassthrough', 'gpspassthrough']);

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
    if (isProtectedSetting(name)) {
      return { verdict: 'deny', reason: `${name} is locked in your My quad profile and can't be changed.` };
    }
    return { verdict: 'allow' };
  }

  if (cmd === 'aux') {
    // aux <slot> <modeId> <auxChannel> <start> <end> <logic> <linkedTo>
    if (rest.length < 3) return { verdict: 'allow' };
    if (isProtectedAux(Number(rest[2]))) {
      const a = quadProfile().protectedAux.find((x) => x.channel === Number(rest[2]));
      return { verdict: 'deny', reason: `AUX${Number(rest[2]) + 1} ${a?.label ?? ''} modes are locked in your My quad profile.` };
    }
    return { verdict: 'confirm', reason: 'Changing modes affects arming and flight modes.' };
  }

  if (cmd === 'profile' || cmd === 'rateprofile') {
    return { verdict: 'allow' }; // switching profile in RAM is harmless; tuning checks the active profile
  }

  return { verdict: 'confirm', reason: `"${cmd}" changes the FC configuration.` };
}

/**
 * Check an aux line against the FC's current aux table: a mode slot that currently sits on a locked
 * switch channel (My quad profile) may not be overwritten either.
 */
export function checkAuxAgainstCurrent(line: string, lockedSlots: ReadonlySet<number>): PolicyResult {
  const m = line.trim().match(/^aux\s+(\d+)/i);
  if (m && lockedSlots.has(Number(m[1]))) {
    return { verdict: 'deny', reason: `Mode slot ${m[1]} is one of your locked ${protectedAuxText()} modes (My quad profile).` };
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
    case 'defaults':
      return 'This resets the FC to factory settings. A backup is taken first; nothing is permanent until you save.';
    default:
      return `"${cmd}" needs your OK.`;
  }
}
