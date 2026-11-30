/**
 * Reads a Betaflight `diff all` (or a pasted CLI block) and compares two of them in plain words.
 * Mirrors how Betaflight scopes settings: global, `profile N` (PIDs) and `rateprofile N` (rates).
 */
import { pidProfileLabel } from './quadprofile';

export interface DiffEntry {
  /** 'global', 'profile 0', 'rateprofile 0' */
  scope: string;
  /** Setting name for `set`, or the command plus its index for others (e.g. 'aux 0', 'serial 1', 'feature GPS'). */
  key: string;
  value: string;
  /** The original line, for showing paste-ready CLI. */
  line: string;
}

export interface DiffDoc {
  /** e.g. "Betaflight / STM32F405 (S405) 4.5.5 ..." */
  firmwareLine?: string;
  boardName?: string;
  entries: DiffEntry[];
}

const SKIP = /^(batch|save|defaults|diff|exit|board_name|manufacturer_id|mcu_id|signature|simplified_tuning|dump|get|status|version)\b/;
/** Commands whose first argument is an index, so `aux 0 ...` and `aux 1 ...` are different entries. */
const INDEXED = new Set(['aux', 'serial', 'resource', 'timer', 'dma', 'adjrange', 'rxrange', 'vtxtable', 'led', 'color', 'mode_color', 'smix', 'mmix', 'servo', 'rxfail', 'vtx', 'osd_layout', 'beacon']);

export function parseDiff(text: string): DiffDoc {
  const doc: DiffDoc = { entries: [] };
  let scope = 'global';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const fw = line.match(/^#\s*(Betaflight\s*\/.*)$/);
      if (fw && !doc.firmwareLine) doc.firmwareLine = fw[1].trim();
      continue;
    }
    const bn = line.match(/^board_name\s+(\S+)/);
    if (bn) doc.boardName = bn[1];
    const sc = line.match(/^(profile|rateprofile)\s+(\d+)$/);
    if (sc) {
      scope = `${sc[1]} ${sc[2]}`;
      continue;
    }
    if (SKIP.test(line)) continue;
    const set = line.match(/^set\s+(\S+)\s*=\s*(.*)$/);
    if (set) {
      upsert(doc, { scope, key: set[1], value: set[2].trim(), line });
      continue;
    }
    const feat = line.match(/^feature\s+(-?)(\S+)$/);
    if (feat) {
      upsert(doc, { scope: 'global', key: `feature ${feat[2]}`, value: feat[1] ? 'off' : 'on', line });
      continue;
    }
    const parts = line.split(/\s+/);
    const cmd = parts[0];
    if ((cmd === 'beeper' || cmd === 'beacon') && parts[1]) {
      // One entry per condition: "beeper -RX_LOST" (off) and "beeper RX_LOST" (on) share a key.
      upsert(doc, { scope: 'global', key: `${cmd} ${parts[1].replace(/^-/, '')}`, value: parts[1].startsWith('-') ? 'off' : 'on', line });
    } else if ((cmd === 'vtxtable' && parts[1] === 'band') || cmd === 'mode_color' || ((cmd === 'resource' || cmd === 'dma') && parts.length > 3)) {
      // Two indexes: "vtxtable band <n> ..." and "mode_color <mode> <function> <color>".
      upsert(doc, { scope: 'global', key: parts.slice(0, 3).join(' '), value: parts.slice(3).join(' '), line });
    } else if (INDEXED.has(cmd) && parts.length > 1) {
      upsert(doc, { scope: 'global', key: `${cmd} ${parts[1]}`, value: parts.slice(2).join(' '), line });
    } else {
      upsert(doc, { scope: 'global', key: cmd, value: parts.slice(1).join(' '), line });
    }
  }
  return doc;
}

function upsert(doc: DiffDoc, e: DiffEntry) {
  const i = doc.entries.findIndex((x) => x.scope === e.scope && x.key === e.key);
  if (i >= 0) doc.entries[i] = e;
  else doc.entries.push(e);
}

export interface Change {
  scope: string;
  key: string;
  kind: 'changed' | 'added' | 'removed';
  from?: string;
  to?: string;
  /** Plain words, e.g. "PID profile 0 (6S): simplified_d_gain 100 → 115". */
  text: string;
  /** Paste-ready CLI that turns the older config into the newer one. */
  cli: string;
}

export function scopeLabel(scope: string): string {
  if (scope === 'global') return 'All batteries';
  const m = scope.match(/^(profile|rateprofile) (\d+)$/);
  if (!m) return scope;
  const n = Number(m[2]);
  if (m[1] === 'rateprofile') return `Rates ${n}`;
  const label = pidProfileLabel(n);
  return `PID profile ${n}${label ? ` (${label})` : ''}`;
}

/** What changed going from `older` to `newer`. Values missing from a diff are at Betaflight's default. */
export function compareDiffs(older: DiffDoc, newer: DiffDoc): Change[] {
  const key = (e: DiffEntry) => `${e.scope}|${e.key}`;
  const a = new Map(older.entries.map((e) => [key(e), e]));
  const b = new Map(newer.entries.map((e) => [key(e), e]));
  const out: Change[] = [];
  for (const [k, e] of b) {
    const o = a.get(k);
    if (!o) out.push(change(e, 'added', undefined, e.value));
    else if (o.value !== e.value) out.push(change(e, 'changed', o.value, e.value));
  }
  for (const [k, o] of a) if (!b.has(k)) out.push(change(o, 'removed', o.value, undefined));
  const order = (s: string) => (s === 'global' ? 0 : s.startsWith('profile') ? 1 : 2);
  return out.sort((x, y) => order(x.scope) - order(y.scope) || x.scope.localeCompare(y.scope) || x.key.localeCompare(y.key));
}

function change(e: DiffEntry, kind: Change['kind'], from: string | undefined, to: string | undefined): Change {
  const where = scopeLabel(e.scope);
  const isSet = e.line.startsWith('set ');
  let text: string;
  let cli: string;
  if (kind === 'changed') {
    text = `${where}: ${e.key} ${from} → ${to}`;
    cli = e.line;
  } else if (kind === 'added') {
    text = `${where}: ${e.key} set to ${to} (was the default)`;
    cli = e.line;
  } else {
    text = `${where}: ${e.key} back to the default (was ${from})`;
    cli = isSet ? `set ${e.key} = (default: check with "get ${e.key}")` : `# ${e.key} removed: was "${e.line}"`;
  }
  return { scope: e.scope, key: e.key, kind, from, to, text, cli };
}

/** Groups changes into a paste-ready CLI block with the right profile lines. */
export function changesToCli(changes: Change[]): string {
  const lines: string[] = [];
  let scope = 'global';
  for (const c of changes) {
    if (c.scope !== scope) {
      lines.push(c.scope === 'global' ? '' : c.scope);
      scope = c.scope;
    }
    lines.push(c.cli);
  }
  return lines.filter((l, i) => l !== '' || i > 0).join('\n');
}
