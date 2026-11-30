/**
 * Motor test (Configurator's Motors tab sliders), with the safety locks Kyle chose on 2026-11-30:
 * props-off tick, battery plugged in, throttle capped, and everything stops when the app stops
 * sending (tab change, unplug, window closed).
 */
export const MOTOR_STOP = 1000;
/** Cap: 35 % (1000-2000 scale). Enough to check order and direction. */
export const MOTOR_TEST_MAX = 1350;
/** The main process stops the motors if the screen hasn't sent a value for this long. */
export const MOTOR_TEST_WATCHDOG_MS = 600;

export function clampMotorValues(values: number[], motorCount = 4): number[] {
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const v = Math.round(Number(values[i]));
    out.push(i < motorCount && Number.isFinite(v) ? Math.max(MOTOR_STOP, Math.min(MOTOR_TEST_MAX, v)) : MOTOR_STOP);
  }
  return out;
}

export function motorTestProblems(o: { propsOff: boolean; voltage?: number; cellCount?: number; usbOnlyVolts: number; practice?: boolean }): string[] {
  const out: string[] = [];
  if (!o.propsOff) out.push('Tick "Props are off" first.');
  if (!o.practice && (o.voltage === undefined || o.voltage < o.usbOnlyVolts)) out.push('Plug the battery in: motors only spin with battery power.');
  return out;
}
