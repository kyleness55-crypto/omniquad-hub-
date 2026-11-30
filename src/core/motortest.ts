/**
 * Motor test (Configurator's Motors tab sliders), with safety locks for everyone:
 * props-off tick, battery plugged in, throttle capped, and everything stops when the app stops
 * sending (tab change, unplug, window closed).
 */
export const MOTOR_STOP = 1000;
/** Cap: 35 % (1000-2000 scale). Enough to check order and direction. */
export const MOTOR_TEST_MAX = 1350;
/** The main process stops the motors if the screen hasn't sent a value for this long. */
export const MOTOR_TEST_WATCHDOG_MS = 600;

/** Speed limits the user can pick (percent). Above the default needs an extra confirm in the app. */
export const MOTOR_TEST_LIMITS = [35, 50, 75, 100];
export const limitToMax = (pct: number) => MOTOR_STOP + 10 * (MOTOR_TEST_LIMITS.includes(pct) ? pct : 35);

export function clampMotorValues(values: number[], motorCount = 4, max = MOTOR_TEST_MAX): number[] {
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const v = Math.round(Number(values[i]));
    out.push(i < motorCount && Number.isFinite(v) ? Math.max(MOTOR_STOP, Math.min(max, v)) : MOTOR_STOP);
  }
  return out;
}

export function motorTestProblems(o: { propsOff: boolean; voltage?: number; cellCount?: number; usbOnlyVolts: number; practice?: boolean }): string[] {
  const out: string[] = [];
  if (!o.propsOff) out.push('Tick "Props are off" first.');
  if (!o.practice && (o.voltage === undefined || o.voltage < o.usbOnlyVolts)) out.push('Plug the battery in: motors only spin with battery power.');
  return out;
}

// ---------------- Motor order wizard ----------------

/** Betaflight motor positions (top view, front up): motor 1..4 = index 0..3. */
export const CORNERS = ['Rear right', 'Front right', 'Rear left', 'Front left'];
/** Spin direction each corner should have, seen from above. Props-in is Betaflight's default. */
export function expectedDirection(corner: number, propsOut: boolean): 'clockwise' | 'counter-clockwise' {
  const cw = corner === 0 || corner === 3; // props in: motor 1 and 4 clockwise
  return cw !== propsOut ? 'clockwise' : 'counter-clockwise';
}

/**
 * New motor_output_reordering after the wizard. Motor i (as Betaflight numbers it now) was seen
 * spinning at corner seen[i]. Motor i drives output current[i], so that output belongs at corner
 * seen[i]. Entries past the first 4 are kept.
 */
export function remapMotorOrder(current: number[], seen: number[]): { order?: number[]; error?: string } {
  if (seen.length !== 4 || seen.some((c) => !Number.isInteger(c) || c < 0 || c > 3)) return { error: 'Pick a corner for all 4 motors.' };
  if (new Set(seen).size !== 4) return { error: 'Two motors were given the same corner. Run the wizard again.' };
  const cur = current.length >= 4 ? current.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
  const order = cur.slice();
  for (let i = 0; i < 4; i++) order[seen[i]] = cur[i];
  return { order };
}

/** "2,3,0,1" -> [2,3,0,1]; falls back to the default order. */
export function parseOrder(v: string | undefined): number[] {
  const a = String(v ?? '').split(',').map((x) => Number(x.trim()));
  return a.length >= 4 && a.every((x) => Number.isInteger(x) && x >= 0 && x < 255) ? a : [0, 1, 2, 3, 4, 5, 6, 7];
}
