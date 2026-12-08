/**
 * Turns a decoded blackbox log into the standard report: Ideal (setpoint) vs Recorded (gyro)
 * charts for the whole flight, the biggest stick snap, and the step response, plus plain-words checks.
 * Step response uses the Wiener deconvolution method of PID-Analyzer / PIDtoolbox.
 */
import { BlackboxLog } from './blackbox';

export const AXES = ['Roll', 'Pitch', 'Yaw'] as const;

export interface Series {
  /** seconds from the start of the log */
  t: number[];
  ideal: number[];
  recorded: number[];
}

export interface AxisReport {
  axis: (typeof AXES)[number];
  trackingErrRms: number;
  setpointRms: number;
  step?: { t: number[]; y: number[]; windows: number; overshootPct: number; delayMs: number; riseMs: number; settled: number };
  noise?: { unfiltered: number; filtered: number };
  full: Series;
  snap?: Series & { at: number };
}

export interface Check {
  level: 'good' | 'ok' | 'look';
  title: string;
  text: string;
}

export interface LogReport {
  name: string;
  logIndex: number;
  firmware: string;
  durationS: number;
  sampleHz: number;
  flyingS: number;
  frames: number;
  corrupt: number;
  vbat?: { start: number; min: number; end: number; /** 2nd percentile while flying: ignores split-second sag on punches */ low: number };
  throttle?: { median: number; p90: number; max: number };
  motors?: { avgPct: number[]; saturatedPct: number; jitterPct: number[] };
  axes: AxisReport[];
  /** Noise spectrum (Blackbox Explorer's analyser): gyro amplitude per frequency, plus throttle vs frequency. */
  spectrum?: Spectrum;
  checks: Check[];
  headlines: Record<string, string>;
  /** Tune settings from the log header (PIDs, rates, filters...), for comparing flights. */
  settings?: Record<string, string>;
}

export interface Spectrum {
  /** Hz, one per bin */
  freqs: number[];
  axes: Array<{ axis: (typeof AXES)[number]; filtered: number[]; unfiltered?: number[] }>;
  /** Biggest noise peaks above 80 Hz (roll + pitch), strongest first. */
  peaks: Array<{ hz: number; amp: number; source: 'filtered' | 'unfiltered' }>;
  /** Throttle (rows, % from 0) vs frequency (columns) amplitude, roll+pitch+yaw. */
  heat?: { source: 'filtered' | 'unfiltered'; throttleStep: number; values: number[][]; max: number };
  nyquist: number;
}

// ---------------- small helpers ----------------

function fft(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) {
    re[i] /= n;
    im[i] /= n;
  }
}

const pct = (arr: number[], p: number) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const rms = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  return a.length ? Math.sqrt(s / a.length) : 0;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Min/max per bucket, so short spikes still show when a whole flight is drawn in ~2000 points. */
function decimate(t: Float64Array, a: Float64Array, b: Float64Array, from: number, to: number, buckets: number): Series {
  const out: Series = { t: [], ideal: [], recorded: [] };
  const n = to - from;
  if (n <= buckets * 2) {
    for (let i = from; i < to; i++) {
      out.t.push(t[i]);
      out.ideal.push(a[i]);
      out.recorded.push(b[i]);
    }
    return out;
  }
  const step = n / buckets;
  for (let k = 0; k < buckets; k++) {
    const s = from + Math.floor(k * step);
    const e = from + Math.floor((k + 1) * step);
    let iMin = s, iMax = s;
    for (let i = s; i < e; i++) {
      if (b[i] < b[iMin]) iMin = i;
      if (b[i] > b[iMax]) iMax = i;
    }
    for (const i of iMin < iMax ? [iMin, iMax] : [iMax, iMin]) {
      out.t.push(t[i]);
      out.ideal.push(a[i]);
      out.recorded.push(b[i]);
    }
  }
  return out;
}

// ---------------- step response ----------------

function stepResponse(sp: Float64Array, gy: Float64Array, fs: number, mask: Uint8Array) {
  const win = 1 << Math.round(Math.log2(fs)); // ~1 s windows, power of two
  const hop = win >> 1;
  const keep = Math.round(0.5 * fs); // first 500 ms
  const han = new Float64Array(win).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1)));
  const acc = new Float64Array(keep);
  let count = 0;
  for (let s = 0; s + win <= sp.length; s += hop) {
    let maxIn = 0;
    let flying = 0;
    for (let i = s; i < s + win; i++) {
      maxIn = Math.max(maxIn, Math.abs(sp[i]));
      flying += mask[i];
    }
    if (maxIn < 20 || flying < win * 0.9) continue;
    const sr = new Float64Array(win), si = new Float64Array(win), gr = new Float64Array(win), gi = new Float64Array(win);
    for (let i = 0; i < win; i++) {
      sr[i] = sp[s + i] * han[i];
      gr[i] = gy[s + i] * han[i];
    }
    fft(sr, si);
    fft(gr, gi);
    let pmax = 0;
    for (let i = 0; i < win; i++) pmax = Math.max(pmax, sr[i] * sr[i] + si[i] * si[i]);
    const reg = pmax * 1e-4;
    const hr = new Float64Array(win), hi = new Float64Array(win);
    for (let i = 0; i < win; i++) {
      const den = sr[i] * sr[i] + si[i] * si[i] + reg;
      hr[i] = (gr[i] * sr[i] + gi[i] * si[i]) / den;
      hi[i] = (gi[i] * sr[i] - gr[i] * si[i]) / den;
    }
    fft(hr, hi, true);
    const step = new Float64Array(keep);
    let c = 0;
    for (let i = 0; i < keep; i++) {
      c += hr[i];
      step[i] = c;
    }
    let ss = 0;
    const a = Math.round(0.2 * fs), b = Math.round(0.4 * fs);
    for (let i = a; i < b; i++) ss += step[i];
    ss /= b - a;
    if (!(ss > 0.5 && ss < 2)) continue; // junk window
    for (let i = 0; i < keep; i++) acc[i] += step[i];
    count++;
  }
  if (count < 3) return undefined;
  const y = Array.from(acc, (v) => v / count);
  const a = Math.round(0.2 * fs), b = Math.round(0.4 * fs);
  const settled = y.slice(a, b).reduce((p, v) => p + v, 0) / (b - a);
  const norm = y.map((v) => v / settled);
  const early = norm.slice(0, Math.round(0.15 * fs));
  const peak = Math.max(...early);
  const at = (lvl: number) => {
    const i = norm.findIndex((v) => v >= lvl);
    return i < 0 ? NaN : (i / fs) * 1000;
  };
  return {
    t: norm.map((_, i) => (i / fs) * 1000),
    y: norm,
    windows: count,
    overshootPct: Math.max(0, (peak - 1) * 100),
    delayMs: at(0.5),
    riseMs: at(0.9),
    settled,
  };
}

/** RMS of the spectrum above 80 Hz (deg/s), averaged over ~0.25 s windows while flying. */
function highFreqRms(x: Float64Array, fs: number, mask: Uint8Array, cutHz = 80): number {
  const win = 256;
  const han = new Float64Array(win).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1)));
  const k0 = Math.ceil((cutHz * win) / fs);
  let total = 0;
  let n = 0;
  for (let s = 0; s + win <= x.length; s += win) {
    let fly = 0;
    let mean = 0;
    for (let i = s; i < s + win; i++) {
      fly += mask[i];
      mean += x[i];
    }
    if (fly < win) continue;
    mean /= win;
    const re = new Float64Array(win), im = new Float64Array(win);
    for (let i = 0; i < win; i++) re[i] = (x[s + i] - mean) * han[i];
    fft(re, im);
    let p = 0;
    for (let k = k0; k < win / 2; k++) p += re[k] * re[k] + im[k] * im[k];
    total += Math.sqrt((2 * p) / (win * win * 0.375));
    n++;
  }
  return n ? total / n : 0;
}

// ---------------- report ----------------

const SPEC_NFFT = 512;
const SPEC_POINTS = 256;

/** Welch spectrum (Hann, 50 % overlap) of x over windows that are fully "flying". Amplitude in deg/s. */
export function welch(x: Float64Array, mask: Uint8Array, nfft = SPEC_NFFT): { amp: Float64Array; windows: number; starts: number[] } | undefined {
  const hann = new Float64Array(nfft).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (nfft - 1)));
  const wsum = hann.reduce((a, b) => a + b, 0);
  const acc = new Float64Array(nfft / 2);
  const starts: number[] = [];
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let s = 0; s + nfft <= x.length; s += nfft / 2) {
    let fly = 0;
    for (let i = s; i < s + nfft; i += 8) fly += mask[i];
    if (fly < (nfft / 8) * 0.9) continue;
    let mean = 0;
    for (let i = 0; i < nfft; i++) mean += x[s + i];
    mean /= nfft;
    for (let i = 0; i < nfft; i++) {
      re[i] = (x[s + i] - mean) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < nfft / 2; k++) acc[k] += (2 * Math.hypot(re[k], im[k])) / wsum;
    starts.push(s);
  }
  if (!starts.length) return undefined;
  for (let k = 0; k < acc.length; k++) acc[k] /= starts.length;
  return { amp: acc, windows: starts.length, starts };
}

function shrink(a: Float64Array, points: number): number[] {
  if (a.length <= points) return Array.from(a, (v) => Math.round(v * 1000) / 1000);
  const out: number[] = [];
  const step = a.length / points;
  for (let i = 0; i < points; i++) {
    let s = 0;
    let n = 0;
    for (let k = Math.floor(i * step); k < Math.floor((i + 1) * step); k++) {
      s += a[k];
      n++;
    }
    out.push(Math.round((s / (n || 1)) * 1000) / 1000);
  }
  return out;
}

/** Local maxima above `minHz`, at least 3x the median level, strongest first. */
export function findPeaks(amp: number[], freqs: number[], minHz = 80, max = 3): Array<{ hz: number; amp: number }> {
  const sorted = [...amp].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 0;
  const out: Array<{ hz: number; amp: number }> = [];
  for (let i = 2; i < amp.length - 2; i++) {
    if (freqs[i] < minHz) continue;
    if (amp[i] >= amp[i - 1] && amp[i] >= amp[i + 1] && amp[i] >= amp[i - 2] && amp[i] >= amp[i + 2] && amp[i] > median * 3) out.push({ hz: Math.round(freqs[i]), amp: amp[i] });
  }
  out.sort((a, b) => b.amp - a.amp);
  const keep: typeof out = [];
  for (const p of out) if (!keep.some((k) => Math.abs(k.hz - p.hz) < 30)) keep.push(p);
  return keep.slice(0, max);
}

function spectrumOf(get: (n: string) => Float64Array | undefined, flying: Uint8Array, fs: number, thrPct: Float64Array | undefined): Spectrum | undefined {
  const nyquist = fs / 2;
  const axes: Spectrum['axes'] = [];
  let bins = 0;
  for (let a = 0; a < 3; a++) {
    const gy = get(`gyroADC[${a}]`);
    if (!gy) continue;
    const f = welch(gy, flying);
    if (!f) continue;
    const u = get(`gyroUnfilt[${a}]`);
    const uf = u ? welch(u, flying) : undefined;
    const filtered = shrink(f.amp, SPEC_POINTS);
    bins = filtered.length;
    axes.push({ axis: AXES[a], filtered, unfiltered: uf ? shrink(uf.amp, SPEC_POINTS) : undefined });
  }
  if (!axes.length) return undefined;
  const freqs = Array.from({ length: bins }, (_, i) => Math.round(((i + 0.5) / bins) * nyquist * 10) / 10);
  const rp = axes.filter((x) => x.axis !== 'Yaw');
  const useUnf = rp.every((x) => x.unfiltered);
  const src: 'filtered' | 'unfiltered' = useUnf ? 'unfiltered' : 'filtered';
  const sum = freqs.map((_, i) => rp.reduce((t, x) => t + (useUnf ? x.unfiltered![i] : x.filtered[i]), 0));
  const peaks = findPeaks(sum, freqs).map((p) => ({ ...p, amp: Math.round(p.amp * 100) / 100, source: src }));
  // Throttle vs frequency
  let heat: Spectrum['heat'];
  if (thrPct) {
    const step = 5;
    const rows = 100 / step;
    const cols = 64;
    const sums = Array.from({ length: rows }, () => new Float64Array(cols));
    const counts = new Array(rows).fill(0);
    const nfft = SPEC_NFFT;
    const re = new Float64Array(nfft);
    const im = new Float64Array(nfft);
    const hann = new Float64Array(nfft).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (nfft - 1)));
    const series = [0, 1, 2].map((a) => get(`${useUnf ? 'gyroUnfilt' : 'gyroADC'}[${a}]`)).filter((x): x is Float64Array => !!x);
    for (let s = 0; s + nfft <= flying.length; s += nfft / 2) {
      let thr = 0;
      let fly = 0;
      for (let i = s; i < s + nfft; i += 8) {
        thr += thrPct[i];
        fly += flying[i];
      }
      if (fly < (nfft / 8) * 0.9) continue;
      const row = Math.max(0, Math.min(rows - 1, Math.floor(thr / (nfft / 8) / step)));
      for (const x of series) {
        let mean = 0;
        for (let i = 0; i < nfft; i++) mean += x[s + i];
        mean /= nfft;
        for (let i = 0; i < nfft; i++) {
          re[i] = (x[s + i] - mean) * hann[i];
          im[i] = 0;
        }
        fft(re, im);
        for (let k = 0; k < nfft / 2; k++) sums[row][Math.floor((k / (nfft / 2)) * cols)] += Math.hypot(re[k], im[k]);
      }
      counts[row]++;
    }
    const values = sums.map((r, i) => Array.from(r, (v) => (counts[i] ? Math.round((v / counts[i]) * 10) / 10 : 0)));
    const max = Math.max(...values.flat());
    if (max > 0) heat = { source: src, throttleStep: step, values, max };
  }
  return { freqs, axes, peaks, heat, nyquist };
}

export function analyzeLog(log: BlackboxLog, name: string): LogReport {
  const f = log.fields;
  const col = (n: string) => f.indexOf(n);
  const N = log.frames.length;
  const get = (n: string, scale = 1) => {
    const c = col(n);
    const a = new Float64Array(N);
    if (c >= 0) for (let i = 0; i < N; i++) a[i] = log.frames[i][c] * scale;
    return c >= 0 ? a : undefined;
  };
  const time = get('time')!;
  const t0 = time[0] ?? 0;
  const t = time.map((v) => (v - t0) / 1e6);
  const durationS = N ? t[N - 1] : 0;
  const dts: number[] = [];
  for (let i = 1; i < Math.min(N, 5000); i++) dts.push(time[i] - time[i - 1]);
  const sampleHz = Math.round(1e6 / (pct(dts, 50) || 1000));
  const thr = get('setpoint[3]') ?? get('rcCommand[3]');
  const flying = new Uint8Array(N);
  const thrPct: number[] = [];
  if (thr) {
    const isSetpoint = col('setpoint[3]') >= 0;
    for (let i = 0; i < N; i++) {
      const p = isSetpoint ? thr[i] / 10 : (thr[i] - 1000) / 10;
      if (p > 8) {
        flying[i] = 1;
        thrPct.push(p);
      }
    }
  }
  const flyingS = thrPct.length / sampleHz;
  let thrAll: Float64Array | undefined;
  if (thr) {
    const isSetpoint = col('setpoint[3]') >= 0;
    thrAll = thr.map((v) => Math.max(0, Math.min(100, isSetpoint ? v / 10 : (v - 1000) / 10)));
  }

  const report: LogReport = {
    name, logIndex: log.index, firmware: log.headers['Firmware revision'] ?? '', durationS: r1(durationS), sampleHz, flyingS: r1(flyingS),
    frames: N, corrupt: log.stats.corrupt, axes: [], checks: [], headlines: {}, settings: pickSettings(log.headers),
  };
  const vb = get('vbatLatest', 0.01);
  if (vb && N) {
    let mn = Infinity;
    const fl: number[] = [];
    for (let i = 0; i < N; i += 10) if (flying[i] && vb[i] > 1) fl.push(vb[i]);
    for (let i = 0; i < N; i++) if (flying[i] && vb[i] > 1) mn = Math.min(mn, vb[i]);
    report.vbat = { start: Math.round(vb[0] * 100) / 100, min: Number.isFinite(mn) ? Math.round(mn * 100) / 100 : 0, end: Math.round(vb[N - 1] * 100) / 100, low: Math.round(pct(fl, 2) * 100) / 100 };
  }
  if (thrPct.length) report.throttle = { median: Math.round(pct(thrPct, 50)), p90: Math.round(pct(thrPct, 90)), max: Math.round(pct(thrPct, 100)) };

  const mo = (log.headers.motorOutput ?? '48,2047').split(',').map(Number);
  const motors: Float64Array[] = [];
  for (let k = 0; k < 4; k++) {
    const m = get(`motor[${k}]`);
    if (m) motors.push(m);
  }
  if (motors.length) {
    const span = mo[1] - mo[0];
    const avgPct = motors.map((m) => {
      let s = 0, n = 0;
      for (let i = 0; i < N; i++) if (flying[i]) { s += m[i]; n++; }
      return n ? Math.round(((s / n - mo[0]) / span) * 1000) / 10 : 0;
    });
    let sat = 0, n = 0;
    for (let i = 0; i < N; i++) if (flying[i]) { n++; if (motors.some((m) => m[i] >= mo[1] - 1)) sat++; }
    const jitterPct = motors.map((m) => Math.round((highFreqRms(m, sampleHz, flying) / span) * 1000) / 10);
    report.motors = { avgPct, saturatedPct: n ? Math.round((sat / n) * 1000) / 10 : 0, jitterPct };
  }

  for (let a = 0; a < 3; a++) {
    const sp = get(`setpoint[${a}]`);
    const gy = get(`gyroADC[${a}]`);
    if (!sp || !gy) continue;
    let e = 0, s2 = 0, n = 0;
    for (let i = 0; i < N; i++) if (flying[i]) {
      e += (sp[i] - gy[i]) ** 2;
      s2 += sp[i] ** 2;
      n++;
    }
    const ax: AxisReport = {
      axis: AXES[a], trackingErrRms: r1(Math.sqrt(e / (n || 1))), setpointRms: r1(Math.sqrt(s2 / (n || 1))),
      full: decimate(t, sp, gy, 0, N, 1500),
    };
    const st = stepResponse(sp, gy, sampleHz, flying);
    if (st) ax.step = { ...st, overshootPct: r1(st.overshootPct), delayMs: r1(st.delayMs), riseMs: r1(st.riseMs), settled: Math.round(st.settled * 100) / 100 };
    const unf = get(`gyroUnfilt[${a}]`);
    if (unf) ax.noise = { unfiltered: r1(highFreqRms(unf, sampleHz, flying)), filtered: r1(highFreqRms(gy, sampleHz, flying)) };
    // biggest stick snap: largest setpoint change over 50 ms while flying
    const d = Math.max(1, Math.round(0.05 * sampleHz));
    let best = -1, bestV = 0;
    for (let i = d; i < N; i++) if (flying[i]) {
      const v = Math.abs(sp[i] - sp[i - d]);
      if (v > bestV) { bestV = v; best = i; }
    }
    if (best > 0 && bestV > 50) {
      const half = Math.round(0.6 * sampleHz);
      const from = Math.max(0, best - half), to = Math.min(N, best + half);
      ax.snap = { ...decimate(t, sp, gy, from, to, 2000), at: r1(t[best]) };
    }
    report.axes.push(ax);
  }
  report.spectrum = spectrumOf(get, flying, sampleHz, thrAll);
  report.checks = checks(report);
  return report;
}

function checks(r: LogReport): Check[] {
  const out: Check[] = [];
  if (r.corrupt > 50) out.push({ level: 'look', title: 'Damaged log', text: `${r.corrupt} damaged spots were skipped. The results may be less reliable. Try a fresh, freshly-formatted SD card.` });
  for (const a of r.axes.filter((x) => x.axis !== 'Yaw')) {
    if (!a.step) continue;
    const o = a.step.overshootPct;
    out.push(
      o > 20
        ? { level: 'look', title: `${a.axis}: bounces past the target`, text: `It overshoots by ${o}%. More damping (D gain slider up a step) or a little less P usually fixes this.` }
        : o > 10
          ? { level: 'ok', title: `${a.axis}: small overshoot`, text: `${o}% overshoot. Fine for freestyle; under 10% would be tighter.` }
          : { level: 'good', title: `${a.axis}: clean response`, text: `Only ${o}% overshoot.` },
    );
    const dl = a.step.delayMs;
    if (Number.isFinite(dl)) out.push(dl > 25
      ? { level: 'look', title: `${a.axis}: feels slow`, text: `Takes ${dl} ms to get halfway to the target. More feedforward or lighter filtering would make it snappier.` }
      : { level: 'good', title: `${a.axis}: quick to respond`, text: `Halfway to the target in ${dl} ms.` });
  }
  for (const a of r.axes) if (a.noise) {
    const f = a.noise.filtered;
    if (f > 3) out.push({ level: 'look', title: `${a.axis}: vibration getting through`, text: `Filtered noise ${f} deg/s above 80 Hz. Check props, motor bearings and screws before changing filters.` });
  }
  if (r.spectrum?.peaks.length) {
    const p = r.spectrum.peaks[0];
    const where = p.source === 'unfiltered' ? 'before the filters' : 'after the filters';
    out.push({ level: 'ok', title: `Main noise around ${p.hz} Hz`, text: `The biggest vibration ${where} is near ${p.hz} Hz. In the throttle chart, a line that climbs with throttle is motor/prop noise (the RPM filter handles that); a straight up-and-down line is frame resonance or a loose part.` });
  }
  if (r.motors) {
    const j = Math.max(...r.motors.jitterPct);
    out.push(j > 2
      ? { level: 'look', title: 'Motors are jittery', text: `Up to ${j}% motor jitter. That heats motors: feel them after a pack. Usually too much D or noise.` }
      : { level: 'good', title: 'Motors are smooth', text: `Motor jitter ${j}% (under 2% is good).` });
    if (r.motors.saturatedPct > 2) out.push({ level: 'ok', title: 'Motors maxed out at times', text: `A motor hit 100% for ${r.motors.saturatedPct}% of the flight. Normal on hard punches, but lots of it means the quad is out of thrust.` });
  }
  if (r.vbat && r.vbat.low > 0) {
    const cells = Math.max(1, Math.round(r.vbat.start / 4.2));
    const per = r.vbat.low / cells;
    if (per < 3.3) out.push({ level: 'look', title: 'Battery ran low', text: `It spent time below ${r.vbat.low} V (${per.toFixed(2)} V per cell) while flying. Land a bit earlier to keep the pack healthy.` });
    else if (r.vbat.min / cells < 3.0) out.push({ level: 'ok', title: 'Big voltage dips on punches', text: `Dipped to ${(r.vbat.min / cells).toFixed(2)} V per cell for a moment. Normal for small packs on hard punches; bigger or higher-C packs sag less.` });
  }
  return out;
}

export interface ViewerData {
  rateHz: number;
  t: number[];
  setpoint: number[][];
  gyro: number[][];
  /** motor outputs in % (0-100) */
  motors: number[][];
  throttle: number[];
  vbat: number[];
}

/** The whole log at about `rateHz`, for the scrub-through viewer (Blackbox Explorer style). */
export function viewerData(log: BlackboxLog, rateHz = 250): ViewerData {
  const f = log.fields;
  const N = log.frames.length;
  const col = (n: string) => f.indexOf(n);
  const ti = col('time');
  const t0 = N ? log.frames[0][ti] : 0;
  const dt = N > 10 ? (log.frames[Math.min(N - 1, 1000)][ti] - t0) / Math.min(N - 1, 1000) : 1000;
  const step = Math.max(1, Math.round(1e6 / dt / rateHz));
  const pick = (c: number, scale = 1, digits = 1) => {
    const out: number[] = [];
    const m = Math.pow(10, digits);
    for (let i = 0; i < N; i += step) out.push(c >= 0 ? Math.round(log.frames[i][c] * scale * m) / m : 0);
    return out;
  };
  const mo = (log.headers.motorOutput ?? '48,2047').split(',').map(Number);
  const span = (mo[1] - mo[0]) || 1;
  const motors = [0, 1, 2, 3].filter((k) => col(`motor[${k}]`) >= 0).map((k) => pick(col(`motor[${k}]`)).map((v) => Math.round(((v - mo[0]) / span) * 1000) / 10));
  const thrC = col('setpoint[3]') >= 0 ? col('setpoint[3]') : col('rcCommand[3]');
  const isSp = col('setpoint[3]') >= 0;
  return {
    rateHz: Math.round(1e6 / dt / step),
    t: pick(ti, 1, 0).map((v) => Math.round(((v - t0) / 1e6) * 10000) / 10000),
    setpoint: [0, 1, 2].map((a) => pick(col(`setpoint[${a}]`))),
    gyro: [0, 1, 2].map((a) => pick(col(`gyroADC[${a}]`))),
    motors,
    throttle: thrC >= 0 ? pick(thrC).map((v) => Math.max(0, Math.min(100, Math.round(isSp ? v / 10 : (v - 1000) / 10)))) : [],
    vbat: col('vbatLatest') >= 0 ? pick(col('vbatLatest'), 0.01, 2) : [],
  };
}

/** Log header fields worth comparing between flights, with plain names. */
export const LOG_SETTING_LABELS: Array<[string, string]> = [
  ['rollPID', 'Roll P, I, D'], ['pitchPID', 'Pitch P, I, D'], ['yawPID', 'Yaw P, I, D'], ['d_min', 'D min (roll, pitch, yaw)'], ['ff_weight', 'Feedforward (roll, pitch, yaw)'],
  ['simplified_master_multiplier', 'Master slider'], ['simplified_pi_gain', 'PI slider'], ['simplified_d_gain', 'D slider'], ['simplified_feedforward_gain', 'Feedforward slider'], ['simplified_i_gain', 'I slider'], ['simplified_dmax_gain', 'D max slider'],
  ['rc_rates', 'Rates: center (rc_rate)'], ['rates', 'Rates: max (srate)'], ['rc_expo', 'Rates: expo'],
  ['angle_limit', 'Angle limit'], ['levelPID', 'Angle strength (level P, I, D)'],
  ['gyro_lpf1_static_hz', 'Gyro lowpass 1 (Hz)'], ['gyro_lpf2_static_hz', 'Gyro lowpass 2 (Hz)'], ['dterm_lpf1_static_hz', 'D term lowpass 1 (Hz)'], ['dterm_lpf2_static_hz', 'D term lowpass 2 (Hz)'],
  ['dyn_notch_count', 'Dynamic notches'], ['dyn_notch_min_hz', 'Dynamic notch min (Hz)'], ['dyn_notch_max_hz', 'Dynamic notch max (Hz)'],
  ['rpm_filter_harmonics', 'RPM filter harmonics'], ['rpm_filter_weights', 'RPM filter weights'], ['rpm_filter_min_hz', 'RPM filter min (Hz)'],
  ['anti_gravity_gain', 'Anti gravity'], ['iterm_relax_cutoff', 'I term relax cutoff'], ['tpa_rate', 'TPA rate'], ['tpa_breakpoint', 'TPA breakpoint'],
  ['feedforward_smooth_factor', 'Feedforward smoothing'], ['feedforward_jitter_factor', 'Feedforward jitter reduction'],
  ['dyn_idle_min_rpm', 'Dynamic idle (x100 rpm)'], ['motorOutput', 'Motor output range'], ['looptime', 'Loop time (us)'],
];

function pickSettings(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k] of LOG_SETTING_LABELS) if (h[k] !== undefined) out[k] = h[k];
  return out;
}
