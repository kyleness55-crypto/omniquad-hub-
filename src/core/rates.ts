/**
 * Betaflight rates maths, like the rates calculator on the Betaflight site: the stick-to-spin curve
 * for every rates type, a summary (center sensitivity and max rate), a converter to ACTUAL rates,
 * and reading rates out of a saved `diff all`.
 * Formulas follow Betaflight 4.5 src/main/fc/rc.c (GPL-3, like this app).
 */
import { parseDiff } from './diff';

export const RATE_TYPES = ['BETAFLIGHT', 'RACEFLIGHT', 'KISS', 'ACTUAL', 'QUICK'] as const;
export type RateType = (typeof RATE_TYPES)[number];
export const RATE_AXES = ['roll', 'pitch', 'yaw'] as const;
export type RateAxisName = (typeof RATE_AXES)[number];

export interface RateAxis {
  /** CLI <axis>_rc_rate */
  rc: number;
  /** CLI <axis>_expo */
  expo: number;
  /** CLI <axis>_srate */
  srate: number;
  /** CLI <axis>_rate_limit (deg/s), default 1998 */
  limit: number;
}

export interface RateSet {
  type: RateType;
  /** CLI quickrates_rc_expo (QUICK rates only) */
  quickExpo: boolean;
  axes: Record<RateAxisName, RateAxis>;
}

const SETPOINT_LIMIT = 1998;
const RC_RATE_INCREMENTAL = 14.54;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Betaflight 4.5 defaults: ACTUAL rates, 70 deg/s center, 670 deg/s max, no expo, on all three axes. */
export const BF45_DEFAULT_RATES: RateSet = {
  type: 'ACTUAL',
  quickExpo: false,
  axes: {
    roll: { rc: 7, expo: 0, srate: 67, limit: SETPOINT_LIMIT },
    pitch: { rc: 7, expo: 0, srate: 67, limit: SETPOINT_LIMIT },
    yaw: { rc: 7, expo: 0, srate: 67, limit: SETPOINT_LIMIT },
  },
};

/** Spin rate (deg/s) for a stick position from -1 to 1, exactly as the flight controller works it out. */
export function rateAt(set: RateSet, axis: RateAxisName, stick: number): number {
  const a = set.axes[axis];
  let x = clamp(stick, -1, 1);
  const ax = Math.abs(x);
  let rate: number;
  switch (set.type) {
    case 'BETAFLIGHT': {
      if (a.expo) {
        const e = a.expo / 100;
        x = x * ax ** 3 * e + x * (1 - e);
      }
      let rc = a.rc / 100;
      if (rc > 2) rc += RC_RATE_INCREMENTAL * (rc - 2);
      rate = 200 * rc * x;
      if (a.srate) rate *= 1 / clamp(1 - ax * (a.srate / 100), 0.01, 1);
      break;
    }
    case 'RACEFLIGHT': {
      x = (1 + 0.01 * a.expo * (x * x - 1)) * x;
      rate = 10 * a.rc * x;
      rate *= 1 + ax * a.srate * 0.01;
      break;
    }
    case 'KISS': {
      const curve = a.expo / 100;
      const use = 1 / clamp(1 - ax * (a.srate / 100), 0.01, 1);
      const cmd = (x ** 3 * curve + x * (1 - curve)) * (a.rc / 1000);
      rate = clamp(2000 * use * cmd, -SETPOINT_LIMIT, SETPOINT_LIMIT);
      break;
    }
    case 'QUICK': {
      const rc = a.rc * 2;
      const maxDps = Math.max(a.srate * 10, rc);
      const e = a.expo / 100;
      const sfc = rc > 0 ? (maxDps / rc - 1) / (maxDps / rc) : 0;
      if (set.quickExpo) {
        const curve = x ** 3 * e + x * (1 - e);
        rate = clamp(curve * rc * (1 / clamp(1 - ax * sfc, 0.01, 1)), -SETPOINT_LIMIT, SETPOINT_LIMIT);
      } else {
        const curve = ax ** 3 * e + ax * (1 - e);
        rate = clamp(x * rc * (1 / clamp(1 - curve * sfc, 0.01, 1)), -SETPOINT_LIMIT, SETPOINT_LIMIT);
      }
      break;
    }
    default: {
      // ACTUAL
      const e = a.expo / 100;
      const ex = ax * (x ** 5 * e + x * (1 - e));
      const center = a.rc * 10;
      const move = Math.max(0, a.srate * 10 - center);
      rate = x * center + move * ex;
    }
  }
  return clamp(rate, -a.limit, a.limit);
}

/** The curve from stick centre (0) to full stick (1), `points` samples. */
export function rateCurve(set: RateSet, axis: RateAxisName, points = 51): Array<{ stick: number; dps: number }> {
  return Array.from({ length: points }, (_, i) => {
    const s = i / (points - 1);
    return { stick: s, dps: rateAt(set, axis, s) };
  });
}

export interface RateSummary {
  /** deg/s per full stick near the centre (what ACTUAL rates call center sensitivity) */
  centerDps: number;
  /** deg/s at full stick */
  maxDps: number;
  /** deg/s at half stick */
  halfDps: number;
}

export function rateSummary(set: RateSet, axis: RateAxisName): RateSummary {
  const h = 1e-5;
  return {
    centerDps: Math.round(rateAt(set, axis, h) / h),
    maxDps: Math.round(rateAt(set, axis, 1)),
    halfDps: Math.round(rateAt(set, axis, 0.5)),
  };
}

/** Plain words for how a max rate feels. Generic guidance for any pilot. */
export function maxRateWords(maxDps: number): string {
  if (maxDps < 400) return 'gentle: slow flips and rolls, easy to control';
  if (maxDps < 600) return 'calm: good for learning acro and smooth cruising';
  if (maxDps <= 850) return 'typical freestyle';
  if (maxDps <= 1100) return 'fast: quick flips and rolls';
  return 'very fast: takes practice to control';
}

/** Reads rates from tab or CLI values (`roll_rc_rate`, `rates_type`...). Missing values use Betaflight 4.5 defaults. */
export function ratesFromValues(v: Record<string, string | undefined>): RateSet {
  const typeRaw = String(v.rates_type ?? '').toUpperCase();
  const type = (RATE_TYPES as readonly string[]).includes(typeRaw) ? (typeRaw as RateType) : BF45_DEFAULT_RATES.type;
  const num = (k: string, d: number) => {
    const n = Number(v[k]);
    return v[k] !== undefined && v[k] !== '' && Number.isFinite(n) ? n : d;
  };
  const axes = {} as Record<RateAxisName, RateAxis>;
  for (const ax of RATE_AXES) {
    const d = BF45_DEFAULT_RATES.axes[ax];
    axes[ax] = { rc: num(`${ax}_rc_rate`, d.rc), expo: num(`${ax}_expo`, d.expo), srate: num(`${ax}_srate`, d.srate), limit: num(`${ax}_rate_limit`, d.limit) };
  }
  return { type, quickExpo: String(v.quickrates_rc_expo ?? '').toUpperCase() === 'ON', axes };
}

/** CLI values for a rate set (the settings the Rateprofile tab edits). */
export function ratesToValues(set: RateSet): Record<string, string> {
  const out: Record<string, string> = { rates_type: set.type };
  for (const ax of RATE_AXES) {
    const a = set.axes[ax];
    out[`${ax}_rc_rate`] = String(a.rc);
    out[`${ax}_expo`] = String(a.expo);
    out[`${ax}_srate`] = String(a.srate);
  }
  if (set.type === 'QUICK') out.quickrates_rc_expo = set.quickExpo ? 'ON' : 'OFF';
  return out;
}

/**
 * The closest ACTUAL rates to any rate set: same center sensitivity and max rate, expo picked so the
 * whole curve matches as well as it can. Values stay inside the CLI ranges (rc_rate 1-255, srate 0-255, expo 0-100).
 */
export function convertToActual(set: RateSet): RateSet {
  const axes = {} as Record<RateAxisName, RateAxis>;
  for (const ax of RATE_AXES) {
    const s = rateSummary(set, ax);
    const rc = clamp(Math.round(s.centerDps / 10), 1, 255);
    const srate = clamp(Math.round(s.maxDps / 10), 0, 255);
    let best = { expo: 0, err: Infinity };
    const target = rateCurve(set, ax, 41);
    for (let expo = 0; expo <= 100; expo++) {
      const trial: RateSet = { type: 'ACTUAL', quickExpo: false, axes: { ...set.axes, [ax]: { rc, expo, srate, limit: set.axes[ax].limit } } };
      let err = 0;
      for (const p of target) err += (rateAt(trial, ax, p.stick) - p.dps) ** 2;
      if (err < best.err) best = { expo, err };
    }
    axes[ax] = { rc, expo: best.expo, srate, limit: set.axes[ax].limit };
  }
  return { type: 'ACTUAL', quickExpo: false, axes };
}

/** Easy ACTUAL rates from three numbers per axis (deg/s center, deg/s max, expo 0-1). */
export function actualRateSet(roll: [number, number, number], pitch: [number, number, number], yaw: [number, number, number]): RateSet {
  const mk = ([c, m, e]: [number, number, number]): RateAxis => ({ rc: clamp(Math.round(c / 10), 1, 255), srate: clamp(Math.round(m / 10), 0, 255), expo: clamp(Math.round(e * 100), 0, 100), limit: SETPOINT_LIMIT });
  return { type: 'ACTUAL', quickExpo: false, axes: { roll: mk(roll), pitch: mk(pitch), yaw: mk(yaw) } };
}

/**
 * Rates out of a saved `diff all` (or a pasted CLI block). Uses the rate profile the file selects at
 * the end (`rateprofile N`), else rate profile 0. Returns undefined if the file has no rate settings
 * at all and does not look like a Betaflight diff.
 */
export function ratesFromDiff(text: string): { set: RateSet; rateprofile: number } | undefined {
  const doc = parseDiff(text);
  const sel = [...text.matchAll(/^\s*rateprofile\s+(\d+)\s*$/gm)];
  const rp = sel.length ? Number(sel[sel.length - 1][1]) : 0;
  const scope = `rateprofile ${rp}`;
  const vals: Record<string, string> = {};
  let found = false;
  for (const e of doc.entries) {
    if (e.scope === scope || (e.scope === 'global' && /^(rates_type|quickrates_rc_expo|(roll|pitch|yaw)_(rc_rate|expo|srate|rate_limit))$/.test(e.key))) {
      vals[e.key] = e.value;
      found = true;
    }
  }
  if (!found && !doc.firmwareLine && !doc.boardName) return undefined;
  return { set: ratesFromValues(vals), rateprofile: rp };
}
