/**
 * "My quad" profile: the owner's board, the settings the app must never change, the switch
 * channels it must leave alone, which PID profile is which battery, and which parts are on the
 * quad. Saved as Documents/OmniQuad Hub/my-quad.json, so none of this is built into the app.
 */

export interface ProtectedAux {
  channel: number; // 0 = AUX1
  label: string;
}

export interface QuadProfile {
  version: 1;
  name: string;
  /** Betaflight board_name, e.g. SPEEDYBEEF405V4. Empty = not set yet (filled from the first connect). */
  board: string;
  /** CLI settings the app, presets, restores and Claude never change. */
  protectedSettings: string[];
  /** AUX channels whose modes are never changed (e.g. camera control). */
  protectedAux: ProtectedAux[];
  /** PID profile -> what it is for, e.g. { 0: '6S', 1: '4S' }. */
  pidProfiles: Record<string, string>;
  /** The PID profile you normally fly. */
  mainPidProfile: number;
  /** Leave motor direction alone in the ESC tab. */
  lockMotorDirection: boolean;
  /** Parts on this quad (ids from the parts catalog or your own parts). */
  parts: string[];
  /** Free text for the Claude panel: experience, flying style, where you buy parts. */
  pilotNotes: string;
}

/** A fresh install: nothing locked, board learned on first connect. */
export const EMPTY_PROFILE: QuadProfile = {
  version: 1,
  name: 'My quad',
  board: '',
  protectedSettings: [],
  protectedAux: [],
  pidProfiles: {},
  mainPidProfile: 0,
  lockMotorDirection: false,
  parts: [],
  pilotNotes: '',
};

/**
 * The values that were built into the app before 0.17 (Kyle's 5 inch). An existing install gets
 * these as its saved profile, so nothing changes for him.
 */
export const LEGACY_PROFILE: QuadProfile = {
  version: 1,
  name: '5 inch freestyle',
  board: 'SPEEDYBEEF405V4',
  protectedSettings: ['motor_output_limit', 'motor_output_reordering', 'auto_profile_cell_count'],
  protectedAux: [{ channel: 2, label: 'camera control' }],
  pidProfiles: { '0': '6S', '1': '4S', '2': '5S' },
  mainPidProfile: 0,
  lockMotorDirection: true,
  parts: ['readytosky-250-5in', 'ae-2207-v2-1960kv', 'gemfan-51499-tri', 'speedybee-f405-v4-fc', 'aero-selfie-60a-4in1', 'akk-x2-ultimate', 'pagoda-58-rhcp-rpsma', 'happymodel-ep1', 'happymodel-es24tx-pro', 'runcam-robin-3', 'ovonic-6s-1100-130c', 'cnhl-6s-1100-130c'],
  pilotNotes:
    'Beginner, learning. Flies a 5 inch 6S freestyle quad in parks, in Angle mode. Buys parts on Amazon. Radio: TX12 with an external ES24TX Pro ELRS module; EP1 receiver. motor_output_reordering 2,3,0,1 is intentional.',
};

let active: QuadProfile = EMPTY_PROFILE;

export const quadProfile = (): QuadProfile => active;
export function setQuadProfile(p: QuadProfile) {
  active = p;
}
export const protectedSettings = (): readonly string[] => active.protectedSettings;
export const isProtectedSetting = (name: string) => active.protectedSettings.includes(name);
export const isProtectedAux = (channel: number) => active.protectedAux.some((a) => a.channel === channel);
export const protectedAuxText = () => active.protectedAux.map((a) => `AUX${a.channel + 1} ${a.label}`).join(', ');
export const pidProfileLabel = (n: number) => active.pidProfiles[String(n)];

const SETTING = /^[a-z][a-z0-9_]{2,40}$/;

/** Checks a profile from disk or the form. Returns a clean copy or the problems. */
export function checkProfile(x: unknown): { profile?: QuadProfile; errors: string[] } {
  const o = x as Partial<QuadProfile>;
  const errors: string[] = [];
  if (!o || typeof o !== 'object') return { errors: ['Not a profile.'] };
  const name = String(o.name ?? '').trim().slice(0, 40) || 'My quad';
  const board = String(o.board ?? '').trim().toUpperCase();
  if (board && !/^[A-Z0-9_]{3,32}$/.test(board)) errors.push('Board name: letters, digits and _ only (as Betaflight shows it, e.g. SPEEDYBEEF405V4).');
  const settings = [...new Set((o.protectedSettings ?? []).map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
  for (const s of settings) if (!SETTING.test(s)) errors.push(`"${s}" isn't a Betaflight setting name.`);
  const aux: ProtectedAux[] = [];
  for (const a of o.protectedAux ?? []) {
    const ch = Number(a?.channel);
    if (!Number.isInteger(ch) || ch < 0 || ch > 15) errors.push('Locked switch channels are AUX1 to AUX16.');
    else if (!aux.some((x) => x.channel === ch)) aux.push({ channel: ch, label: String(a?.label ?? '').trim().slice(0, 30) || 'locked' });
  }
  const pidProfiles: Record<string, string> = {};
  for (const [k, v] of Object.entries(o.pidProfiles ?? {})) {
    if (!/^[0-3]$/.test(k)) errors.push('PID profiles are 0 to 3.');
    else if (String(v).trim()) pidProfiles[k] = String(v).trim().slice(0, 20);
  }
  const main = Number(o.mainPidProfile ?? 0);
  if (!Number.isInteger(main) || main < 0 || main > 3) errors.push('Main PID profile is 0 to 3.');
  const parts = [...new Set((o.parts ?? []).map(String).filter((p) => /^[a-z0-9-]+$/.test(p)))];
  if (errors.length) return { errors };
  return {
    profile: { version: 1, name, board, protectedSettings: settings, protectedAux: aux.sort((a, b) => a.channel - b.channel), pidProfiles, mainPidProfile: main, lockMotorDirection: o.lockMotorDirection === true, parts, pilotNotes: String(o.pilotNotes ?? '').trim().slice(0, 800) },
    errors: [],
  };
}

/** Settings it makes sense to offer as "lock this" ticks (the user can type others). */
export const SUGGESTED_LOCKS: Array<{ name: string; why: string }> = [
  { name: 'motor_output_limit', why: 'Caps motor power (e.g. for a high-KV build).' },
  { name: 'motor_output_reordering', why: 'Motor order remap for how the ESC is wired.' },
  { name: 'auto_profile_cell_count', why: 'Which PID profile the battery cell count picks.' },
  { name: 'motor_poles', why: 'Must match the motors for the RPM filter.' },
  { name: 'align_board', why: 'Board orientation in the frame.' },
  { name: 'vtx_power', why: 'Keep the VTX at a legal power level.' },
];
