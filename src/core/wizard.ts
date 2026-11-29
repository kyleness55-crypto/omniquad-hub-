/**
 * Starting tune wizard: a safe first tune from the build's specs, before there are any logs.
 * Uses Betaflight 4.5's simplified tuning sliders (so PIDs stay in proportion) plus filter, idle and
 * rate starting points that are common for each prop size. Every suggestion says why.
 * Nothing is applied here: the suggestions go into the PID Tuning tab as edits to review.
 */
import { Part, buildTotals } from './parts';

export type Style = 'cinematic' | 'freestyle' | 'racing';
export type Feel = 'smooth' | 'stock' | 'sharp';

export interface WizardInput {
  propIn: number;
  cells: number;
  kv?: number;
  /** All-up weight with battery, grams (estimate is fine). */
  weightG?: number;
  /** Tri-blade / high-pitch props. */
  aggressiveProps: boolean;
  style: Style;
  feel: Feel;
  /** Also suggest rates (Actual). */
  includeRates: boolean;
}

export interface Suggestion {
  name: string;
  value: string;
  why: string;
}

/** Defaults from the parts Kyle owns (frame, motors, props, battery). */
export function wizardDefaults(parts: Part[]): WizardInput {
  const owned = parts.filter((p) => p.owned);
  const prop = owned.find((p) => p.category === 'prop');
  const motor = owned.find((p) => p.category === 'motor');
  const bat = owned.find((p) => p.category === 'battery');
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  const totals = buildTotals(owned);
  const batW = num(bat?.specs?.typicalWeightG) ?? bat?.weightG ?? 0;
  const weight = totals.allUpWeightG ?? (totals.knownWeightG ? Math.round(totals.knownWeightG + (bat?.weightG === undefined ? batW : 0)) : undefined);
  return {
    propIn: num(prop?.specs?.diameterIn) ?? 5,
    cells: num(bat?.specs?.cells) ?? num(Number(String(motor?.specs?.cells ?? '').replace(/\D/g, ''))) ?? 6,
    kv: num(motor?.specs?.kv),
    weightG: weight,
    aggressiveProps: (num(prop?.specs?.blades) ?? 2) >= 3 && (num(prop?.specs?.pitchIn) ?? 0) >= 4.3,
    style: 'freestyle',
    feel: 'sharp',
    includeRates: false,
  };
}

interface Base { master: number; d: number; idle: number; rpmMin: number; gyro: number; dterm: number }
function baseFor(propIn: number): { b: Base; label: string } {
  if (propIn <= 3.5) return { b: { master: 120, d: 110, idle: 40, rpmMin: 120, gyro: 120, dterm: 110 }, label: '3 inch' };
  if (propIn <= 4.5) return { b: { master: 110, d: 105, idle: 35, rpmMin: 100, gyro: 110, dterm: 105 }, label: '4 inch' };
  if (propIn <= 5.6) return { b: { master: 100, d: 100, idle: 30, rpmMin: 80, gyro: 100, dterm: 100 }, label: '5 inch' };
  if (propIn <= 6.5) return { b: { master: 95, d: 110, idle: 25, rpmMin: 70, gyro: 95, dterm: 95 }, label: '6 inch' };
  return { b: { master: 90, d: 115, idle: 20, rpmMin: 60, gyro: 85, dterm: 90 }, label: '7 inch or bigger' };
}

/** Typical all-up weight for the prop size, to tell light from heavy builds. */
function typicalWeight(propIn: number): number {
  if (propIn <= 3.5) return 280;
  if (propIn <= 4.5) return 450;
  if (propIn <= 5.6) return 650;
  if (propIn <= 6.5) return 800;
  return 1000;
}

export function suggestTune(i: WizardInput): Suggestion[] {
  const { b, label } = baseFor(i.propIn);
  const out: Suggestion[] = [];
  let master = b.master;
  let d = b.d;
  let ff = 100;
  let idle = b.idle;
  let dterm = b.dterm;
  const whyMaster: string[] = [`${label} props start at ${b.master}`];
  const whyD: string[] = [`${label} start at ${b.d}`];
  const whyFf: string[] = [];

  const heavy = i.weightG !== undefined && i.weightG > typicalWeight(i.propIn) * 1.12;
  const light = i.weightG !== undefined && i.weightG < typicalWeight(i.propIn) * 0.85;
  if (heavy) {
    master += 5;
    d += 5;
    whyMaster.push(`+5 because ${i.weightG} g is heavy for ${label} (more weight needs more authority)`);
    whyD.push('+5 for the extra weight (heavier quads bounce more after flips)');
  } else if (light) {
    master -= 5;
    whyMaster.push(`-5 because ${i.weightG} g is light for ${label}`);
  }
  if (i.aggressiveProps) {
    d += 5;
    whyD.push('+5 for aggressive tri-blade props (they bite harder, so more damping)');
  }
  if (i.cells <= 4 && i.propIn > 4.5) {
    idle -= 5;
  }
  if (i.style === 'cinematic') {
    ff = 80;
    d += 5;
    dterm -= 10;
    whyFf.push('cinematic: softer stick response looks smoother on video');
    whyD.push('+5 for cinematic: calmer stops');
  } else if (i.style === 'racing') {
    ff = 120;
    whyFf.push('racing: fastest stick response');
  } else {
    whyFf.push('freestyle: stock stick response');
  }
  if (i.feel === 'sharp') {
    ff += 10;
    master += 5;
    whyFf.push('+10 because you like it a bit sharper than stock');
    whyMaster.push('+5 for a slightly sharper feel');
  } else if (i.feel === 'smooth') {
    ff -= 10;
    whyFf.push('-10 for a smoother feel');
  }

  out.push({ name: 'simplified_pids_mode', value: 'RPY', why: 'Use the sliders, like Configurator, so all PIDs stay in proportion.' });
  out.push({ name: 'simplified_master_multiplier', value: String(master), why: whyMaster.join(', ') + '.' });
  out.push({ name: 'simplified_d_gain', value: String(d), why: whyD.join(', ') + '.' });
  out.push({ name: 'simplified_feedforward_gain', value: String(ff), why: whyFf.join(', ') + '.' });
  for (const [n, why] of [
    ['simplified_pi_gain', 'Stock tracking to start; change it after a log.'],
    ['simplified_i_gain', 'Stock I to start.'],
    ['simplified_dmax_gain', 'Stock dynamic damping.'],
    ['simplified_pitch_d_gain', 'Stock pitch balance.'],
    ['simplified_pitch_pi_gain', 'Stock pitch balance.'],
  ] as const) out.push({ name: n, value: '100', why });
  out.push({ name: 'simplified_gyro_filter', value: 'ON', why: 'Use the filter slider.' });
  out.push({ name: 'simplified_gyro_filter_multiplier', value: String(b.gyro), why: `${label}: ${b.gyro === 100 ? 'stock' : b.gyro > 100 ? 'smaller quads are less noisy and benefit from lighter filtering' : 'bigger props make lower-frequency noise, so filter more'}.` });
  out.push({ name: 'simplified_dterm_filter', value: 'ON', why: 'Use the filter slider.' });
  out.push({ name: 'simplified_dterm_filter_multiplier', value: String(dterm), why: `${label}${i.style === 'cinematic' ? ', cinematic (a bit more filtering)' : ''}.` });
  out.push({ name: 'dyn_idle_min_rpm', value: String(idle), why: `${label}${i.cells <= 4 && i.propIn > 4.5 ? ' on 4S' : ''}: keeps the motors from stalling on fast drops (x100 rpm).` });
  out.push({ name: 'rpm_filter_min_hz', value: String(b.rpmMin), why: `${label}: lowest motor noise frequency to follow.` });
  out.push({ name: 'dshot_bidir', value: 'ON', why: 'Needed for the RPM filter, the best noise filter in Betaflight.' });

  if (i.includeRates) {
    const r = i.style === 'cinematic' ? { c: 15, m: 50, e: 40 } : i.style === 'racing' ? { c: 23, m: 70, e: 30 } : { c: 20, m: 67, e: 54 };
    out.push({ name: 'rates_type', value: 'ACTUAL', why: 'Actual rates: easy to read (center and max in degrees per second).' });
    for (const ax of ['roll', 'pitch'] as const) {
      out.push({ name: `${ax}_rc_rate`, value: String(r.c), why: `Center sensitivity ${r.c * 10} deg/s.` });
      out.push({ name: `${ax}_srate`, value: String(r.m), why: `Max rate ${r.m * 10} deg/s.` });
      out.push({ name: `${ax}_expo`, value: String(r.e), why: `Expo ${(r.e / 100).toFixed(2)}: softer around center.` });
    }
    out.push({ name: 'yaw_rc_rate', value: '20', why: 'Yaw center 200 deg/s.' });
    out.push({ name: 'yaw_srate', value: '50', why: 'Yaw max 500 deg/s.' });
    out.push({ name: 'yaw_expo', value: '30', why: 'Yaw expo 0.30.' });
  }
  return out;
}
