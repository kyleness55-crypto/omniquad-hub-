/**
 * 5.8 GHz channel planner for flying with friends: picks channels that are far apart and avoid
 * intermodulation (IMD), the ghost signals two transmitters make at 2*f1 - f2 that land on a third
 * pilot's channel. Same idea as the IMD tables race organisers use; the search is our own.
 */

export interface PlanChannel {
  /** Band letter as the VTX table names it (A, B, E, F, R...). */
  band: string;
  /** Band number in the VTX table (for vtx_band). */
  bandNumber?: number;
  channel: number;
  freq: number;
}

/** The common analog 5.8 GHz bands (Boscam A, B, E, Fatshark F, Raceband R). */
export const STANDARD_58_BANDS: Array<{ letter: string; name: string; freqs: number[] }> = [
  { letter: 'A', name: 'BOSCAM_A', freqs: [5865, 5845, 5825, 5805, 5785, 5765, 5745, 5725] },
  { letter: 'B', name: 'BOSCAM_B', freqs: [5733, 5752, 5771, 5790, 5809, 5828, 5847, 5866] },
  { letter: 'E', name: 'BOSCAM_E', freqs: [5705, 5685, 5665, 5645, 5885, 5905, 5925, 5945] },
  { letter: 'F', name: 'FATSHARK', freqs: [5740, 5760, 5780, 5800, 5820, 5840, 5860, 5880] },
  { letter: 'R', name: 'RACEBAND', freqs: [5658, 5695, 5732, 5769, 5806, 5843, 5880, 5917] },
];

/** The 5.8 GHz ISM band. Channels outside it need a licence (or aren't allowed) in many countries. */
export const ISM_58 = { min: 5725, max: 5875 };

/** Channels from a VTX table (or the standard bands). Zero / missing frequencies are skipped. */
export function channelsFrom(bands: Array<{ letter: string; number?: number; freqs: number[] }>): PlanChannel[] {
  const out: PlanChannel[] = [];
  for (const b of bands) b.freqs.forEach((f, i) => { if (f > 0) out.push({ band: b.letter, bandNumber: b.number, channel: i + 1, freq: f }); });
  return out;
}

const IMD_WINDOW = 35;
const GOOD_GAP = 40;

/** Intermodulation score: 0 = clean. Every 2*f1-f2 product within 35 MHz of a used channel adds to it. */
export function imdScore(freqs: number[]): number {
  let sum = 0;
  for (let i = 0; i < freqs.length; i++)
    for (let j = 0; j < freqs.length; j++) {
      if (i === j) continue;
      const p = 2 * freqs[i] - freqs[j];
      for (let k = 0; k < freqs.length; k++) {
        const d = Math.abs(p - freqs[k]);
        if (d < IMD_WINDOW) sum += (IMD_WINDOW - d) ** 2;
      }
    }
  return Math.round(sum / 10);
}

export function minGap(freqs: number[]): number {
  const s = [...freqs].sort((a, b) => a - b);
  let g = Infinity;
  for (let i = 1; i < s.length; i++) g = Math.min(g, s[i] - s[i - 1]);
  return g;
}

export interface PlanOptions {
  /** Pilots who need a channel from the plan (1-8). */
  pilots: number;
  /** Frequencies other pilots already use and won't change (MHz). */
  taken?: number[];
  /** Prefer channels inside the 5725-5875 MHz ISM band. Default true. */
  preferIsm?: boolean;
}

export interface Plan {
  picks: Array<{ freq: number; options: PlanChannel[] }>;
  taken: number[];
  minGapMhz: number;
  imd: number;
  rating: 'great' | 'good' | 'ok' | 'crowded';
  notes: string[];
}

function cost(all: number[], preferIsm: boolean, newOnes: number[]): number {
  const g = all.length > 1 ? minGap(all) : GOOD_GAP;
  let c = imdScore(all) + 60 * Math.max(0, GOOD_GAP - g) ** 2;
  if (preferIsm) for (const f of newOnes) if (f < ISM_58.min || f > ISM_58.max) c += 400;
  return c;
}

function search(cands: number[], n: number, score: (pick: number[]) => number): number[] {
  let best: number[] = [];
  let bestCost = Infinity;
  if (n > 0 && n <= 4) {
    const idx = Array.from({ length: n }, (_, i) => i);
    for (;;) {
      const pick = idx.map((i) => cands[i]);
      const c = score(pick);
      if (c < bestCost) { bestCost = c; best = pick; }
      let k = n - 1;
      while (k >= 0 && idx[k] === cands.length - n + k) k--;
      if (k < 0) break;
      idx[k]++;
      for (let m = k + 1; m < n; m++) idx[m] = idx[m - 1] + 1;
    }
  } else if (n > 4) {
    // Greedy start from each candidate, then swap members while it helps.
    for (const start of cands) {
      let pick = [start];
      while (pick.length < n) {
        let bf = 0, bc = Infinity;
        for (const f of cands) if (!pick.includes(f)) { const c = score([...pick, f]); if (c < bc) { bc = c; bf = f; } }
        pick.push(bf);
      }
      let cur = score(pick), improved = true;
      while (improved) {
        improved = false;
        for (let i = 0; i < pick.length; i++)
          for (const f of cands) {
            if (pick.includes(f)) continue;
            const trial = pick.map((x, j) => (j === i ? f : x));
            const c = score(trial);
            if (c < cur) { cur = c; pick = trial; improved = true; }
          }
      }
      if (cur < bestCost) { bestCost = cur; best = pick; }
    }
  }
  return best;
}

/** Best channels for `pilots` more transmitters, given what's already taken. */
export function planChannels(channels: PlanChannel[], opt: PlanOptions): Plan {
  const preferIsm = opt.preferIsm !== false;
  const taken = [...new Set((opt.taken ?? []).filter((f) => f > 0))];
  const want = Math.max(1, Math.min(8, Math.round(opt.pilots)));
  const cands = [...new Set(channels.map((c) => c.freq))].filter((f) => !taken.includes(f)).sort((a, b) => a - b);
  const inIsm = (f: number) => f >= ISM_58.min && f <= ISM_58.max;
  const gapOf = (pick: number[]) => { const a = [...taken, ...pick]; return a.length > 1 ? minGap(a) : Infinity; };
  let best: number[];
  let ismNote: string | undefined;
  const n = Math.min(want, cands.length);
  if (preferIsm) {
    const ism = cands.filter(inIsm);
    const inside = ism.length >= n ? search(ism, n, (p) => cost([...taken, ...p], false, p)) : [];
    const outside = search(cands, n, (p) => cost([...taken, ...p], true, p));
    // Stay inside the ISM band unless that leaves pilots too close together.
    if (inside.length === n && (gapOf(inside) >= 30 || gapOf(inside) >= gapOf(outside) - 5)) best = inside;
    else {
      best = outside;
      if (best.some((f) => !inIsm(f))) ismNote = `${n} channels don't fit far enough apart inside ${ISM_58.min}-${ISM_58.max} MHz, so some picks are outside it.`;
    }
  } else best = search(cands, n, (p) => cost([...taken, ...p], false, p));
  best.sort((a, b) => a - b);
  const all = [...taken, ...best];
  const gap = all.length > 1 ? minGap(all) : Infinity;
  const imd = imdScore(all);
  const rating: Plan['rating'] = gap >= 37 && imd === 0 ? 'great' : gap >= 30 && imd < 60 ? 'good' : gap >= 20 ? 'ok' : 'crowded';
  const notes: string[] = [];
  if (n < want) notes.push(`Only ${n} free channel${n === 1 ? '' : 's'} left to pick from.`);
  if (all.length > 6) notes.push('More than 6 analog pilots at once is always crowded: fly in groups or use low power (25 mW).');
  if (ismNote) notes.push(ismNote);
  if (best.some((f) => f < ISM_58.min || f > ISM_58.max)) notes.push(`Some picks are outside ${ISM_58.min}-${ISM_58.max} MHz. Check they are allowed where you fly (many need an amateur radio licence).`);
  notes.push('Everyone should fly on low power (25 mW) when close together, and power up on the pad only when it is your turn.');
  return {
    picks: best.map((f) => ({ freq: f, options: channels.filter((c) => c.freq === f) })),
    taken,
    minGapMhz: Number.isFinite(gap) ? gap : 0,
    imd,
    rating,
    notes,
  };
}

/** How well one channel sits with the others (for "is my channel OK?"). */
export function checkChannel(freq: number, others: number[]): { gap: number; imd: number; ok: boolean; text: string } {
  const all = [freq, ...others.filter((f) => f > 0 && f !== freq)];
  if (all.length < 2) return { gap: Infinity, imd: 0, ok: true, text: 'No other pilots entered.' };
  const gap = Math.min(...all.slice(1).map((f) => Math.abs(f - freq)));
  const imd = imdScore(all);
  const ok = gap >= 30 && imd < 60;
  const text = gap < 20 ? `Only ${gap} MHz from another pilot: you will see each other's video.` : !ok ? `${gap} MHz from the nearest pilot, but the channels mix into ghost signals (IMD ${imd}).` : `${gap} MHz from the nearest pilot, little interference expected.`;
  return { gap, imd, ok, text };
}
