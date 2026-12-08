/**
 * Compare flights, like PIDtoolbox: several logs side by side (step response, tracking, noise) plus
 * which tune settings changed between them, read from each log's header. The maths is our own
 * (analysis.ts); nothing is copied from PIDtoolbox.
 */
import { AXES, LOG_SETTING_LABELS, LogReport } from './analysis';

export interface FlightSummary {
  name: string;
  flyingS: number;
  axes: Array<{ axis: string; overshootPct?: number; delayMs?: number; missDps: number; noiseFiltered?: number; noiseUnfiltered?: number; step?: { t: number[]; y: number[] } }>;
  jitterPct?: number;
  /** Roll + pitch filtered gyro noise per frequency (deg/s), for one overlay chart. */
  spectrum?: { freqs: number[]; amp: number[] };
}

export interface FlightComparison {
  flights: FlightSummary[];
  /** Settings that differ between at least two flights. */
  changed: Array<{ key: string; label: string; values: Array<string | undefined> }>;
  /** Plain-words differences from the first flight to the last one. */
  summary: string[];
}

const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

export function summarizeFlight(r: LogReport): FlightSummary {
  let spectrum: FlightSummary['spectrum'];
  const s = r.spectrum;
  if (s) {
    const rp = s.axes.filter((a) => a.axis !== 'Yaw');
    if (rp.length) spectrum = { freqs: s.freqs, amp: s.freqs.map((_, i) => round(rp.reduce((acc, a) => acc + (a.filtered[i] ?? 0), 0) / rp.length, 4)) };
  }
  return {
    name: r.name,
    flyingS: r.flyingS,
    jitterPct: r.motors ? Math.max(...r.motors.jitterPct) : undefined,
    spectrum,
    axes: r.axes.map((a) => ({
      axis: a.axis,
      overshootPct: a.step?.overshootPct,
      delayMs: a.step && Number.isFinite(a.step.delayMs) ? a.step.delayMs : undefined,
      missDps: a.trackingErrRms,
      noiseFiltered: a.noise?.filtered,
      noiseUnfiltered: a.noise?.unfiltered,
      step: a.step ? { t: a.step.t, y: a.step.y } : undefined,
    })),
  };
}

/** Flights in the order given (oldest first is easiest to read). */
export function compareFlights(reports: LogReport[]): FlightComparison {
  const flights = reports.map(summarizeFlight);
  const changed: FlightComparison['changed'] = [];
  for (const [key, label] of LOG_SETTING_LABELS) {
    const values = reports.map((r) => r.settings?.[key]);
    const seen = new Set(values.filter((v) => v !== undefined));
    if (seen.size > 1) changed.push({ key, label, values });
  }
  const summary: string[] = [];
  if (flights.length >= 2) {
    const a = flights[0];
    const b = flights[flights.length - 1];
    for (const axis of AXES) {
      if (axis === 'Yaw') continue;
      const x = a.axes.find((q) => q.axis === axis);
      const y = b.axes.find((q) => q.axis === axis);
      if (!x || !y) continue;
      const bits: string[] = [];
      if (x.overshootPct !== undefined && y.overshootPct !== undefined && Math.abs(y.overshootPct - x.overshootPct) >= 3)
        bits.push(`overshoot ${y.overshootPct < x.overshootPct ? 'down' : 'up'} ${x.overshootPct}% → ${y.overshootPct}% (${y.overshootPct < x.overshootPct ? 'less bounce' : 'more bounce'})`);
      if (x.delayMs !== undefined && y.delayMs !== undefined && Math.abs(y.delayMs - x.delayMs) >= 2)
        bits.push(`delay ${x.delayMs} → ${y.delayMs} ms (${y.delayMs < x.delayMs ? 'quicker' : 'slower'})`);
      if (x.missDps > 0 && Math.abs(y.missDps - x.missDps) / x.missDps >= 0.15)
        bits.push(`tracking miss ${x.missDps} → ${y.missDps} deg/s (${y.missDps < x.missDps ? 'follows the sticks better' : 'follows the sticks less closely'})`);
      if (x.noiseFiltered !== undefined && y.noiseFiltered !== undefined && x.noiseFiltered > 0 && Math.abs(y.noiseFiltered - x.noiseFiltered) / x.noiseFiltered >= 0.2)
        bits.push(`vibration after filters ${x.noiseFiltered} → ${y.noiseFiltered} (${y.noiseFiltered < x.noiseFiltered ? 'smoother' : 'noisier'})`);
      if (bits.length) summary.push(`${axis}: ${bits.join('; ')}.`);
    }
    if (a.jitterPct !== undefined && b.jitterPct !== undefined && Math.abs(b.jitterPct - a.jitterPct) >= 0.5)
      summary.push(`Motor jitter ${a.jitterPct}% → ${b.jitterPct}% (${b.jitterPct < a.jitterPct ? 'cooler motors likely' : 'feel the motors after a pack'}).`);
    if (!summary.length) summary.push('No big differences between the first and last flight on these numbers.');
    if (!changed.length) summary.push('The tune settings in the log headers are the same, so differences come from the flying, props, weather or battery, not the tune.');
    summary.push('Fly the same kind of moves in each flight (snaps, punches) so the comparison is fair.');
  }
  return { flights, changed, summary };
}
