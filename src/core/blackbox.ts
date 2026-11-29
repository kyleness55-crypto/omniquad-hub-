/**
 * Betaflight blackbox log decoder (.BFL / .BBL), following Blackbox Explorer's flightlog_parser.js
 * and decoders.js (GPL-3.0): headers, I/P main frames with predictors, S slow frames and E events.
 * A file can hold several logs (one per arm); each starts with "H Product:".
 */

const MARKER = 'H Product:Blackbox flight data recorder by Nicholas Sherlock';

export interface FrameDef {
  names: string[];
  signed: number[];
  predictor: number[];
  encoding: number[];
}

export interface BlackboxEvent {
  type: string;
  /** Index into the main frames at the time of the event. */
  atFrame: number;
  data?: Record<string, number>;
}

export interface BlackboxLog {
  index: number;
  headers: Record<string, string>;
  /** Main frame field names (I frame order). */
  fields: string[];
  /** One row per main frame, values in field order. */
  frames: Int32Array[];
  events: BlackboxEvent[];
  stats: { iFrames: number; pFrames: number; slowFrames: number; corrupt: number; bytes: number };
}

export function splitLogs(buf: Uint8Array): Array<{ start: number; end: number }> {
  const needle = Buffer.from(MARKER, 'latin1');
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  const starts: number[] = [];
  let i = b.indexOf(needle);
  while (i >= 0) {
    starts.push(i);
    i = b.indexOf(needle, i + needle.length);
  }
  return starts.map((s, k) => ({ start: s, end: k + 1 < starts.length ? starts[k + 1] : b.length }));
}

// ---------------- byte reader ----------------

class Stream {
  pos: number;
  eof = false;
  constructor(private d: Uint8Array, start: number, public end: number) {
    this.pos = start;
  }
  byte(): number {
    if (this.pos < this.end) return this.d[this.pos++];
    this.eof = true;
    return 0;
  }
  peek(): number {
    return this.pos < this.end ? this.d[this.pos] : -1;
  }
  uvb(): number {
    let result = 0;
    let shift = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.byte();
      if (this.eof) return 0;
      result = result | ((b & 0x7f) << shift);
      if (b < 128) return result >>> 0;
      shift += 7;
    }
    return 0;
  }
  svb(): number {
    const u = this.uvb();
    return (u >>> 1) ^ -(u & 1);
  }
  u32(): number {
    return (this.byte() | (this.byte() << 8) | (this.byte() << 16) | (this.byte() << 24)) >>> 0;
  }
}

const sx = (v: number, bits: number) => (v << (32 - bits)) >> (32 - bits);

function tag2_3s32(s: Stream, out: number[]) {
  let lead = s.byte();
  switch (lead >> 6) {
    case 0:
      out[0] = sx((lead >> 4) & 3, 2);
      out[1] = sx((lead >> 2) & 3, 2);
      out[2] = sx(lead & 3, 2);
      break;
    case 1:
      out[0] = sx(lead & 0x0f, 4);
      lead = s.byte();
      out[1] = sx(lead >> 4, 4);
      out[2] = sx(lead & 0x0f, 4);
      break;
    case 2:
      out[0] = sx(lead & 0x3f, 6);
      out[1] = sx(s.byte() & 0x3f, 6);
      out[2] = sx(s.byte() & 0x3f, 6);
      break;
    case 3:
      for (let i = 0; i < 3; i++) {
        switch (lead & 3) {
          case 0:
            out[i] = sx(s.byte(), 8);
            break;
          case 1:
            out[i] = sx(s.byte() | (s.byte() << 8), 16);
            break;
          case 2:
            out[i] = sx(s.byte() | (s.byte() << 8) | (s.byte() << 16), 24);
            break;
          case 3:
            out[i] = s.byte() | (s.byte() << 8) | (s.byte() << 16) | (s.byte() << 24);
            break;
        }
        lead >>= 2;
      }
      break;
  }
}

function tag8_4s16v2(s: Stream, out: number[]) {
  let selector = s.byte();
  let nibble = 0;
  let buffer = 0;
  for (let i = 0; i < 4; i++) {
    switch (selector & 3) {
      case 0:
        out[i] = 0;
        break;
      case 1:
        if (nibble === 0) {
          buffer = s.byte();
          out[i] = sx(buffer >> 4, 4);
          nibble = 1;
        } else {
          out[i] = sx(buffer & 0x0f, 4);
          nibble = 0;
        }
        break;
      case 2:
        if (nibble === 0) out[i] = sx(s.byte(), 8);
        else {
          let c = (buffer & 0x0f) << 4;
          buffer = s.byte();
          c |= buffer >> 4;
          out[i] = sx(c, 8);
        }
        break;
      case 3:
        if (nibble === 0) {
          const c1 = s.byte();
          const c2 = s.byte();
          out[i] = sx((c1 << 8) | c2, 16);
        } else {
          const c1 = s.byte();
          const c2 = s.byte();
          out[i] = sx(((buffer & 0x0f) << 12) | (c1 << 4) | (c2 >> 4), 16);
          buffer = c2;
        }
        break;
    }
    selector >>= 2;
  }
}

function tag8_4s16v1(s: Stream, out: number[]) {
  let selector = s.byte();
  for (let i = 0; i < 4; i++) {
    switch (selector & 3) {
      case 0:
        out[i] = 0;
        break;
      case 1: {
        const c = s.byte();
        out[i] = sx(c & 0x0f, 4);
        i++;
        selector >>= 2;
        out[i] = sx(c >> 4, 4);
        break;
      }
      case 2:
        out[i] = sx(s.byte(), 8);
        break;
      case 3:
        out[i] = sx(s.byte() | (s.byte() << 8), 16);
        break;
    }
    selector >>= 2;
  }
}

// ---------------- headers ----------------

function parseHeaders(d: Uint8Array, start: number, end: number): { headers: Record<string, string>; dataStart: number } {
  const headers: Record<string, string> = {};
  let p = start;
  while (p < end && d[p] === 0x48 /* H */ && d[p + 1] === 0x20) {
    let e = p;
    while (e < end && d[e] !== 0x0a) e++;
    const line = Buffer.from(d.subarray(p + 2, e)).toString('latin1');
    const c = line.indexOf(':');
    if (c > 0) headers[line.slice(0, c)] = line.slice(c + 1).trim();
    p = e + 1;
  }
  return { headers, dataStart: p };
}

function frameDef(h: Record<string, string>, t: string, fallbackNames?: string[]): FrameDef | undefined {
  const names = h[`Field ${t} name`]?.split(',') ?? fallbackNames;
  if (!names) return undefined;
  const nums = (k: string) => (h[`Field ${t} ${k}`] ?? '').split(',').filter((x) => x !== '').map(Number);
  return { names, signed: nums('signed'), predictor: nums('predictor'), encoding: nums('encoding') };
}

// ---------------- parse ----------------

const FRAME_TYPES = new Set([0x49, 0x50, 0x53, 0x45, 0x47, 0x48]); // I P S E G H

export function parseLog(d: Uint8Array, start: number, end: number, index = 0): BlackboxLog {
  const { headers, dataStart } = parseHeaders(d, start, end);
  const I = frameDef(headers, 'I');
  if (!I) throw new Error('This file has no blackbox field list. Is it a Betaflight log?');
  const P = frameDef(headers, 'P', I.names)!;
  P.signed = I.signed;
  const S = frameDef(headers, 'S');
  const G = frameDef(headers, 'G');
  const H = frameDef(headers, 'H');
  const dataVersion = Number(headers['Data version'] ?? 2);
  const minthrottle = Number(headers.minthrottle ?? 1150);
  const motorOutput = (headers.motorOutput ?? '48,2047').split(',').map(Number);
  const vbatref = Number(headers.vbatref ?? 4095);
  const iInterval = Math.max(1, Number(headers['I interval'] ?? 32));
  let pNum = 1;
  let pDenom = 1;
  const pi = headers['P interval'] ?? '1';
  if (pi.includes('/')) [pNum, pDenom] = pi.split('/').map(Number);
  else pDenom = Number(pi) || 1;
  const idx = (n: string) => I.names.indexOf(n);
  const iterIdx = idx('loopIteration');
  const timeIdx = idx('time');
  const motor0Idx = idx('motor[0]');
  const n = I.names.length;

  const log: BlackboxLog = { index, headers, fields: I.names, frames: [], events: [], stats: { iFrames: 0, pFrames: 0, slowFrames: 0, corrupt: 0, bytes: end - start } };
  const s = new Stream(d, dataStart, end);
  let prev: Int32Array | undefined;
  let prev2: Int32Array | undefined;
  let valid = false;
  let lastIter = -1;
  let lastTime = -1;
  const shouldHave = (i: number) => ((i % iInterval) + pNum - 1) % pDenom < pNum;
  const skipped = () => {
    if (lastIter < 0) return 0;
    let i = lastIter + 1;
    while (!shouldHave(i)) i++;
    return i - lastIter - 1;
  };
  const tmp = new Array<number>(8).fill(0);

  const readFields = (def: FrameDef, cur: Int32Array, history: boolean, isP: boolean) => {
    const cnt = def.names.length;
    for (let i = 0; i < cnt; i++) {
      const enc = def.encoding[i];
      let group = 1;
      switch (enc) {
        case 0:
          tmp[0] = s.svb();
          break;
        case 1:
          tmp[0] = s.uvb();
          break;
        case 3:
          tmp[0] = -sx(s.uvb(), 14);
          break;
        case 6: {
          let j = i + 1;
          for (; j < i + 8 && j < cnt; j++) if (def.encoding[j] !== 6) break;
          group = j - i;
          if (group === 1) tmp[0] = s.svb();
          else {
            let hdr = s.byte();
            for (let k = 0; k < group; k++, hdr >>= 1) tmp[k] = hdr & 1 ? s.svb() : 0;
          }
          break;
        }
        case 7:
          tag2_3s32(s, tmp);
          group = 3;
          break;
        case 8:
          if (dataVersion < 2) tag8_4s16v1(s, tmp);
          else tag8_4s16v2(s, tmp);
          group = 4;
          break;
        case 9:
          tmp[0] = 0;
          break;
        default:
          throw new Error(`unknown encoding ${enc}`);
      }
      for (let k = 0; k < group && i + k < cnt; k++) {
        const f = i + k;
        let v = tmp[k];
        switch (def.predictor[f]) {
          case 0:
            break;
          case 1:
            if (history && prev) v += prev[f];
            break;
          case 2:
            if (history && prev) v += 2 * prev[f] - (prev2 ?? prev)[f];
            break;
          case 3:
            if (history && prev) v += Math.trunc((prev[f] + (prev2 ?? prev)[f]) / 2);
            break;
          case 4:
            v += minthrottle;
            break;
          case 5:
            v += cur[motor0Idx];
            break;
          case 6:
            v = skipped() + 1 + (prev ? prev[f] : 0);
            break;
          case 8:
            v += 1500;
            break;
          case 9:
            v += vbatref;
            break;
          case 11:
            v += motorOutput[0];
            break;
          default:
            break; // GPS home / last main frame time: not needed for main frames
        }
        cur[f] = v;
      }
      i += group - 1;
    }
    void isP;
  };

  const resync = (from: number) => {
    log.stats.corrupt++;
    valid = false;
    s.pos = from + 1;
    s.eof = false;
    while (s.pos < end && !FRAME_TYPES.has(d[s.pos])) s.pos++;
  };

  while (s.pos < end) {
    const frameStart = s.pos;
    const type = s.byte();
    try {
      if (type === 0x49 || type === 0x50) {
        const isP = type === 0x50;
        if (isP && (!valid || !prev)) {
          // can't decode a P frame without a good previous frame: skip to the next marker
          readFields(P, new Int32Array(n), false, true);
          if (!s.eof && !FRAME_TYPES.has(s.peek()) && s.peek() !== -1) resync(frameStart);
          continue;
        }
        const cur = new Int32Array(n);
        readFields(isP ? P : I, cur, isP, isP);
        if (s.eof || (!FRAME_TYPES.has(s.peek()) && s.peek() !== -1)) {
          resync(frameStart);
          continue;
        }
        // sanity like Blackbox Explorer: iteration and time must move forward by a sane amount
        if (lastIter >= 0 && (cur[iterIdx] < lastIter || cur[iterIdx] > lastIter + 5000 || (timeIdx >= 0 && (cur[timeIdx] < lastTime || cur[timeIdx] > lastTime + 10_000_000)))) {
          if (!isP) {
            // an I frame resets the stream
          } else {
            log.stats.corrupt++;
            valid = false;
            continue;
          }
        }
        if (isP) log.stats.pFrames++;
        else log.stats.iFrames++;
        prev2 = isP ? prev : cur;
        prev = cur;
        valid = true;
        lastIter = cur[iterIdx];
        lastTime = timeIdx >= 0 ? cur[timeIdx] : 0;
        log.frames.push(cur);
      } else if (type === 0x53 && S) {
        readFields(S, new Int32Array(S.names.length), false, false);
        if (!FRAME_TYPES.has(s.peek()) && s.peek() !== -1) resync(frameStart);
        else log.stats.slowFrames++;
      } else if (type === 0x47 && G) {
        readFields(G, new Int32Array(G.names.length), false, false);
      } else if (type === 0x48 && H) {
        readFields(H, new Int32Array(H.names.length), false, false);
      } else if (type === 0x45) {
        const ev = s.byte();
        const at = log.frames.length;
        if (ev === 0) log.events.push({ type: 'sync beep', atFrame: at, data: { time: s.uvb() } });
        else if (ev === 13) {
          const fn = s.byte();
          if (fn & 0x80) s.u32();
          else s.svb();
          log.events.push({ type: 'inflight adjustment', atFrame: at, data: { fn } });
        } else if (ev === 14) {
          const iteration = s.uvb();
          const time = s.uvb();
          log.events.push({ type: 'logging resume', atFrame: at, data: { iteration, time } });
          lastIter = iteration;
          lastTime = time;
        } else if (ev === 15) log.events.push({ type: 'disarm', atFrame: at, data: { reason: s.uvb() } });
        else if (ev === 30) log.events.push({ type: 'flight mode', atFrame: at, data: { flags: s.uvb(), lastFlags: s.uvb() } });
        else if (ev === 40) log.events.push({ type: 'imu failure', atFrame: at, data: { code: s.uvb() } });
        else if (ev === 255) {
          const text = Buffer.from(d.subarray(s.pos, Math.min(end, s.pos + 11))).toString('latin1');
          if (text.startsWith('End of log')) {
            log.events.push({ type: 'log end', atFrame: at });
            break;
          }
          resync(frameStart); // a stray 0xFF inside corrupt data, not a real end
        } else {
          resync(frameStart);
        }
      } else {
        resync(frameStart);
      }
    } catch {
      resync(frameStart);
    }
  }
  return log;
}

/** Every log in a file. */
export function parseBlackboxFile(buf: Uint8Array): BlackboxLog[] {
  return splitLogs(buf).map((r, i) => parseLog(buf, r.start, r.end, i));
}
