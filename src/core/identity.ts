/** Parsing of `version`, `status` and `profile` output, and the connect-time safety check. */

export interface VersionInfo {
  firmware: string; // "Betaflight"
  target: string; // "STM32F405"
  boardIdentifier: string; // "S405"
  version: string; // "4.5.5"
  mspApi?: string;
  manufacturerId?: string;
  boardName?: string;
}

export interface StatusInfo {
  cpuLoadPercent?: number;
  voltage?: number; // volts
  cellCount?: number;
  batteryState?: string;
  armingDisableFlags: string[];
}

// "# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025 / 08:47:02 (77d01ba3b) MSP API: 1.46"
const VERSION_RE = /^#\s*(\S+)\s*\/\s*(\S+)\s*\((\S+)\)\s+(\d+\.\d+\.\d+\S*)(?:.*MSP API:\s*(\S+))?/m;
const BOARD_RE = /^#\s*board:\s*manufacturer_id:\s*(\S*),\s*board_name:\s*(\S+)/m;

export function parseVersion(text: string): VersionInfo | undefined {
  const m = text.match(VERSION_RE);
  if (!m) return undefined;
  const b = text.match(BOARD_RE);
  return {
    firmware: m[1],
    target: m[2],
    boardIdentifier: m[3],
    version: m[4],
    mspApi: m[5],
    manufacturerId: b?.[1] || undefined,
    boardName: b?.[2],
  };
}

export function parseStatus(text: string): StatusInfo {
  const out: StatusInfo = { armingDisableFlags: [] };
  const cpu = text.match(/CPU:\s*(\d+)%/);
  if (cpu) out.cpuLoadPercent = Number(cpu[1]);
  // "Voltage: 2484 * 0.01V (6S battery - OK)"
  const v = text.match(/Voltage:\s*(\d+)\s*\*\s*0\.01V\s*\((\d+)S battery\s*-\s*([^)]+)\)/);
  if (v) {
    out.voltage = Number(v[1]) / 100;
    out.cellCount = Number(v[2]);
    out.batteryState = v[3].trim();
  }
  const a = text.match(/Arming disable flags:(.*)$/m);
  if (a) out.armingDisableFlags = a[1].trim().split(/\s+/).filter(Boolean);
  return out;
}

/** `profile` with no argument prints "profile 0". */
export function parseProfile(text: string): number | undefined {
  const m = text.match(/^profile\s+(\d+)/m);
  return m ? Number(m[1]) : undefined;
}

export interface Problem {
  level: 'stop' | 'warn';
  message: string;
}

export interface IdentityReport {
  version?: VersionInfo;
  status: StatusInfo;
  profile?: number;
  problems: Problem[];
  /** True when the app may only read (firmware it wasn't built for). */
  readOnly: boolean;
  /** True when battery-dependent features (profile check, ESC mode) can't be trusted. */
  batteryOk: boolean;
  summary: string;
}

import { quadProfile } from './quadprofile';
export const SUPPORTED_SERIES = '4.5.';
/** Below this the FC is on USB power only (USB can read up to about 5 V). Real packs are 2S or more. */
export const USB_ONLY_VOLTS = 6;

export function checkIdentity(versionText: string, statusText: string, profileText: string): IdentityReport {
  const version = parseVersion(versionText);
  const status = parseStatus(statusText);
  const profile = parseProfile(profileText);
  const problems: Problem[] = [];
  let readOnly = false;
  let batteryOk = true;

  if (!version) {
    problems.push({ level: 'stop', message: "Couldn't read the firmware version. Is this a Betaflight flight controller?" });
    readOnly = true;
  } else {
    if (version.firmware.toLowerCase() !== 'betaflight') {
      problems.push({ level: 'stop', message: `This FC runs ${version.firmware}, not Betaflight. OmniQuad Hub only supports Betaflight.` });
      readOnly = true;
    } else if (!version.version.startsWith(SUPPORTED_SERIES)) {
      problems.push({
        level: 'warn',
        message: `Betaflight ${version.version} isn't a version this app was built for (4.5.x). Everything stays read only.`,
      });
      readOnly = true;
    }
    const expected = quadProfile().board;
    if (version.boardName && expected && version.boardName !== expected) {
      problems.push({ level: 'warn', message: `Board is ${version.boardName}, not your ${expected} (My quad profile "${quadProfile().name}"). Double-check you plugged in the right quad, or update the profile on the Home tab.` });
    }
  }

  const v = status.voltage;
  const cells = status.cellCount;
  if (v === undefined || cells === undefined) {
    problems.push({ level: 'warn', message: "Couldn't read the battery voltage." });
    batteryOk = false;
  } else if (v < USB_ONLY_VOLTS) {
    problems.push({
      level: 'warn',
      message: 'No battery plugged in (USB power only). You can read settings, but the profile check and ESC mode need the battery: plug the battery in first, then USB.',
    });
    const qp = quadProfile();
    if (profile !== undefined && Object.keys(qp.pidProfiles).length && profile !== qp.mainPidProfile) {
      const main = qp.pidProfiles[String(qp.mainPidProfile)];
      problems.push({
        level: 'warn',
        message: `PID profile ${profile} is active, not your main profile ${qp.mainPidProfile}${main ? ` (${main})` : ''}. On USB power the FC sees no battery, so it can't pick by cell count. Before flying, plug the battery in first, then USB.`,
      });
    }
    batteryOk = false;
  } else if (cells <= 1) {
    problems.push({
      level: 'stop',
      message: `The FC reads your ${v.toFixed(2)} V battery as ${cells}S, which means the battery went in after USB and the wrong profile may be active. Unplug USB, plug the battery in first, then USB, and connect again.`,
    });
    batteryOk = false;
  } else {
    const perCell = v / cells;
    if (perCell < 3.0 || perCell > 4.4) {
      problems.push({ level: 'warn', message: `${v.toFixed(2)} V for ${cells}S is ${perCell.toFixed(2)} V per cell, which looks wrong. Check the cell count.` });
    }
    // If the My quad profile names a PID profile for this cell count (e.g. "6S"), check it's the active one.
    const want = Object.entries(quadProfile().pidProfiles).find(([, label]) => new RegExp(`\\b${cells}S\\b`, 'i').test(label));
    if (want && profile !== undefined && profile !== Number(want[0])) {
      problems.push({ level: 'warn', message: `${cells}S battery but profile ${profile} is active. Your My quad profile says profile ${want[0]} is for ${want[1]}.` });
    }
  }

  const parts: string[] = [];
  if (version) parts.push(`${version.boardName ?? version.target}, ${version.firmware} ${version.version}`);
  if (batteryOk && v !== undefined) parts.push(`${cells}S battery at ${v.toFixed(2)} V`);
  else if (v !== undefined && v < USB_ONLY_VOLTS) parts.push('USB power only');
  if (profile !== undefined) parts.push(`profile ${profile} active`);
  const stopped = problems.some((p) => p.level === 'stop');
  const summary = (stopped ? 'Connected, but stopped: ' : 'Connected to ') + parts.join(', ');

  return { version, status, profile, problems, readOnly, batteryOk, summary };
}
