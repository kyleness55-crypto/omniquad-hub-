/**
 * Betaflight presets (same files and format as Configurator's Presets tab, from
 * github.com/betaflight/firmware-presets), plus the user's own presets saved in the same format.
 * Every line still goes through the app's policy check before it is sent.
 */
import { checkCommand, PolicyContext } from './policy';

export const PRESETS_BASE = 'https://raw.githubusercontent.com/betaflight/firmware-presets/master/';

export interface PresetIndexEntry {
  fullPath: string;
  title: string;
  firmware_version: string[];
  category: string;
  status: string;
  keywords: string[];
  author: string;
  priority?: number;
}

export interface PresetOption {
  group?: string;
  name: string;
  checked: boolean;
  lines: string[];
}

export interface Preset {
  title: string;
  category?: string;
  author?: string;
  status?: string;
  firmware: string[];
  description: string[];
  warnings: string[];
  includes: string[];
  /** Body lines outside any option, in order, with option markers kept as `\u0000<index>`. */
  body: string[];
  options: PresetOption[];
}

const DIRECTIVE = /^#\$\s*([A-Z_]+)(?:\s*\(([A-Z]+)\))?\s*:?\s*(.*)$/;

/** Plain words from a preset description line (drops HTML and markdown link syntax). */
function plain(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1')
    .replace(/[*_`]{1,3}/g, '')
    .trim();
}

export function parsePreset(text: string): Preset {
  const p: Preset = { title: '', firmware: [], description: [], warnings: [], includes: [], body: [], options: [] };
  let group: string | undefined;
  let current: PresetOption | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const d = line.match(DIRECTIVE);
    if (d) {
      const [, key, flag, rest] = d;
      if (key === 'TITLE') p.title = rest.trim();
      else if (key === 'FIRMWARE_VERSION') p.firmware.push(rest.trim());
      else if (key === 'CATEGORY') p.category = rest.trim();
      else if (key === 'AUTHOR') p.author = rest.trim();
      else if (key === 'STATUS') p.status = rest.trim();
      else if (key === 'DESCRIPTION') p.description.push(plain(rest));
      else if (key === 'WARNING' || key === 'DISCLAIMER') p.warnings.push(plain(rest));
      else if (key === 'INCLUDE') p.includes.push(rest.trim());
      else if (key === 'OPTION_GROUP') {
        const m = rest.match(/^BEGIN\s*:?\s*(.*)$/);
        group = m ? m[1].trim() : undefined;
      } else if (key === 'OPTION') {
        const m = rest.match(/^BEGIN\s*(?:\((CHECKED|UNCHECKED)\))?\s*:?\s*(.*)$/);
        if (m) {
          current = { group, name: m[2].trim(), checked: (m[1] ?? flag) === 'CHECKED', lines: [] };
          p.options.push(current);
          p.body.push(`\u0000${p.options.length - 1}`);
        } else current = undefined;
      }
      continue;
    }
    // "#$ OPTION BEGIN (CHECKED): name" puts the flag before the colon; handle that form too.
    const opt = line.match(/^#\$\s*OPTION\s+BEGIN\s*\((CHECKED|UNCHECKED)\)\s*:\s*(.*)$/);
    if (opt) {
      current = { group, name: opt[2].trim(), checked: opt[1] === 'CHECKED', lines: [] };
      p.options.push(current);
      p.body.push(`\u0000${p.options.length - 1}`);
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    if (current) current.lines.push(line);
    else p.body.push(line);
  }
  return p;
}

/** Lines a preset would send, with includes first (resolved by the caller) and chosen options in place. */
export function presetLines(p: Preset, chosen: ReadonlySet<number>, includeTexts: Record<string, string> = {}, depth = 0): string[] {
  const out: string[] = [];
  if (depth < 4) for (const inc of p.includes) if (includeTexts[inc]) out.push(...presetLines(parsePreset(includeTexts[inc]), defaultChoices(parsePreset(includeTexts[inc])), includeTexts, depth + 1));
  for (const l of p.body) {
    if (l.startsWith('\u0000')) {
      const i = Number(l.slice(1));
      if (chosen.has(i)) out.push(...p.options[i].lines);
    } else out.push(l);
  }
  return out.filter((l) => !/^(save|exit|defaults|batch|reboot|bl|dfu|msc)\b/i.test(l));
}

export function defaultChoices(p: Preset): Set<number> {
  return new Set(p.options.map((o, i) => (o.checked ? i : -1)).filter((i) => i >= 0));
}

export interface LineCheck {
  line: string;
  ok: boolean;
  needsConfirm: boolean;
  reason?: string;
}

/** Run each line through the same policy as the CLI: locked settings and other profiles are refused. */
export function checkPresetLines(lines: string[], ctx: PolicyContext): LineCheck[] {
  return lines.map((line) => {
    const r = checkCommand(line, ctx);
    return { line, ok: r.verdict !== 'deny', needsConfirm: r.verdict === 'confirm', reason: r.verdict === 'allow' ? undefined : r.reason };
  });
}

/** The user's own preset in the official format, so it can be shared or loaded the same way. */
export function ownPresetText(title: string, description: string, lines: string[], author = ''): string {
  const head = [`#$ TITLE: ${title.trim() || 'My preset'}`, '#$ FIRMWARE_VERSION: 4.5', '#$ CATEGORY: TUNE', '#$ STATUS: COMMUNITY', `#$ AUTHOR: ${author.trim() || 'OmniQuad Hub user'}`];
  for (const d of description.split(/\r?\n/)) if (d.trim()) head.push(`#$ DESCRIPTION: ${d.trim()}`);
  const body = lines.map((l) => l.trim()).filter((l) => l && !/^(save|exit|defaults|batch)\b/i.test(l));
  return [...head, '', ...body, ''].join('\n');
}

export function searchIndex(index: PresetIndexEntry[], q: string, category: string, firmware: string): PresetIndexEntry[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return index
    .filter((p) => (!firmware || p.firmware_version.includes(firmware)) && (!category || p.category === category))
    .filter((p) => words.every((w) => `${p.title} ${p.author} ${p.keywords.join(' ')}`.toLowerCase().includes(w)))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.title.localeCompare(b.title));
}
