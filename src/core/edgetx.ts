/**
 * EdgeTX radios: reads the radio's SD card files (RADIO/radio.yml and MODELS/*.yml), the same
 * files EdgeTX Companion reads, and makes small, surgical edits to a model file.
 *
 * Edits only touch the lines they change, so everything else in the file stays exactly as
 * EdgeTX wrote it. The caller backs the file up before writing.
 */

// ---------------- Tiny YAML reader (the subset EdgeTX writes) ----------------

export interface YNode {
  key?: string;
  /** Scalar value with quotes removed; undefined for a block. */
  value?: string;
  quoted: boolean;
  /** 0-based line of this node. */
  line: number;
  /** One past the last line of this node's block. */
  end: number;
  indent: number;
  isItem: boolean;
  children: YNode[];
}

function unquote(v: string): { value: string; quoted: boolean } {
  const t = v.trim();
  if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'")))) return { value: t.slice(1, -1).replace(/\\"/g, '"'), quoted: true };
  return { value: t, quoted: false };
}

export function parseYaml(text: string): YNode {
  const lines = text.split(/\r?\n/);
  const root: YNode = { quoted: false, line: -1, end: lines.length, indent: -1, isItem: false, children: [] };
  const stack: YNode[] = [root];
  const push = (n: YNode) => {
    while (stack.length > 1 && stack[stack.length - 1].indent >= n.indent) stack.pop();
    stack[stack.length - 1].children.push(n);
    stack.push(n);
  };
  lines.forEach((raw, i) => {
    if (!raw.trim() || raw.trim().startsWith('#')) return;
    let indent = raw.length - raw.trimStart().length;
    let rest = raw.trimStart();
    if (rest === '-' || rest.startsWith('- ')) {
      push({ quoted: false, line: i, end: i + 1, indent, isItem: true, children: [] });
      if (rest === '-') return;
      const after = rest.slice(1);
      indent += 1 + (after.length - after.trimStart().length);
      rest = after.trimStart();
    }
    const m = rest.match(/^("[^"]*"|[^:]+):(?:\s+(.*))?$/) ?? rest.match(/^("[^"]*"|[^:]+):$/);
    if (!m) {
      // A bare scalar list item ("- value").
      const top = stack[stack.length - 1];
      if (top.isItem && top.line === i) Object.assign(top, unquote(rest));
      return;
    }
    const key = unquote(m[1]).value;
    const v = m[2] !== undefined && m[2].trim() !== '' ? unquote(m[2]) : undefined;
    push({ key, value: v?.value, quoted: v?.quoted ?? false, line: i, end: i + 1, indent, isItem: false, children: [] });
  });
  const fixEnd = (n: YNode): number => {
    for (const c of n.children) n.end = Math.max(n.end, fixEnd(c));
    return n.end;
  };
  for (const c of root.children) fixEnd(c);
  return root;
}

export const child = (n: YNode | undefined, key: string): YNode | undefined => n?.children.find((c) => c.key === key);
const val = (n: YNode | undefined, key: string): string | undefined => child(n, key)?.value;
const num = (n: YNode | undefined, key: string, d = 0): number => {
  const v = Number(val(n, key));
  return Number.isFinite(v) ? v : d;
};

// ---------------- Radio ----------------

export type SwitchKind = '2pos' | '3pos' | 'momentary';

export interface RadioSwitch {
  id: string; // 'SA'
  kind: SwitchKind;
  name?: string;
}

export interface RadioInfo {
  board?: string;
  boardName: string;
  semver?: string;
  currentModel?: string;
  switches: RadioSwitch[];
  /** True when the switch list came from radio.yml (not guessed from models). */
  switchesKnown: boolean;
  internalElrs?: boolean;
}

/** Popular EdgeTX radios that fly ExpressLRS. Names only; switches are always read from the radio. */
export const RADIOS: Array<{ board: string; name: string; internalElrs?: boolean; note?: string }> = [
  { board: 'tx12', name: 'RadioMaster TX12', note: 'ELRS through an external module bay (or the ELRS version of TX12 MK II).' },
  { board: 'tx12mk2', name: 'RadioMaster TX12 MK II' },
  { board: 'zorro', name: 'RadioMaster Zorro' },
  { board: 'boxer', name: 'RadioMaster Boxer' },
  { board: 'pocket', name: 'RadioMaster Pocket', internalElrs: true },
  { board: 'mt12', name: 'RadioMaster MT12', internalElrs: true },
  { board: 'gx12', name: 'RadioMaster GX12', internalElrs: true },
  { board: 'tx16s', name: 'RadioMaster TX16S' },
  { board: 't20', name: 'Jumper T20', internalElrs: true },
  { board: 't14', name: 'Jumper T14', internalElrs: true },
  { board: 't15', name: 'Jumper T15', internalElrs: true },
  { board: 'tpro', name: 'Jumper T-Pro' },
  { board: 'tprov2', name: 'Jumper T-Pro V2' },
  { board: 'tlite', name: 'Jumper T-Lite' },
  { board: 'tlitef4', name: 'Jumper T-Lite V2' },
  { board: 'lr3pro', name: 'BetaFPV LiteRadio 3 Pro' },
  { board: 'commando8', name: 'iFlight Commando 8', internalElrs: true },
];

export function radioName(board?: string): string {
  if (!board) return 'EdgeTX radio';
  return RADIOS.find((r) => r.board === board.toLowerCase())?.name ?? `EdgeTX radio (${board})`;
}

function switchKind(v: string | undefined): SwitchKind | undefined {
  const t = (v ?? '').toLowerCase();
  if (!t || t.includes('none')) return undefined;
  if (t.includes('toggle')) return 'momentary';
  if (t.includes('3')) return '3pos';
  if (t.includes('2')) return '2pos';
  return undefined;
}

export function parseRadio(text: string): RadioInfo {
  const y = parseYaml(text);
  const board = val(y, 'board');
  const switches: RadioSwitch[] = [];
  for (const s of child(y, 'switchConfig')?.children ?? []) {
    if (!s.key) continue;
    const kind = switchKind(s.value ?? val(s, 'type'));
    if (kind) switches.push({ id: s.key, kind, name: val(s, 'name') || undefined });
  }
  return {
    board,
    boardName: radioName(board),
    semver: val(y, 'semver'),
    currentModel: val(y, 'currModelFilename'),
    switches,
    switchesKnown: switches.length > 0,
    internalElrs: RADIOS.find((r) => r.board === board?.toLowerCase())?.internalElrs,
  };
}

// ---------------- Model ----------------

export interface Mix {
  index: number;
  destCh: number; // 0-based
  srcRaw: string;
  weight: number;
  offset: number;
  swtch: string;
  mltpx: string;
  name: string;
  curveType: number;
}

export interface Input {
  index: number;
  chn: number; // input number, 0-based
  srcRaw: string;
  weight: number;
  expo: number | undefined; // curve value when curve type is expo
  curveType: number;
  name: string;
  swtch: string;
}

export interface Timer {
  index: number;
  start: number;
  mode: string;
  swtch: string;
  name: string;
}

export interface ModuleInfo {
  index: number; // 0 internal, 1 external
  type: string;
  channelsStart: number;
  channelsCount: number;
  failsafeMode: string;
}

export interface Model {
  name: string;
  mixes: Mix[];
  inputs: Input[];
  inputNames: Record<number, string>;
  timers: Timer[];
  modules: ModuleInfo[];
  channelNames: Record<number, string>;
}

const curveOf = (n: YNode) => ({ type: num(child(n, 'curve'), 'type'), value: num(child(n, 'curve'), 'value') });

export function parseModel(text: string): Model {
  const y = parseYaml(text);
  const mixes = (child(y, 'mixData')?.children ?? []).map((m, index) => ({
    index,
    destCh: num(m, 'destCh'),
    srcRaw: val(m, 'srcRaw') ?? '',
    weight: num(m, 'weight', 100),
    offset: num(m, 'offset'),
    swtch: val(m, 'swtch') ?? 'NONE',
    mltpx: val(m, 'mltpx') ?? 'ADD',
    name: val(m, 'name') ?? '',
    curveType: curveOf(m).type,
  }));
  const inputs = (child(y, 'expoData')?.children ?? []).map((e, index) => {
    const c = curveOf(e);
    return { index, chn: num(e, 'chn'), srcRaw: val(e, 'srcRaw') ?? '', weight: num(e, 'weight', 100), curveType: c.type, expo: c.type === 1 ? c.value : undefined, name: val(e, 'name') ?? '', swtch: val(e, 'swtch') ?? 'NONE' };
  });
  const inputNames: Record<number, string> = {};
  for (const n of child(y, 'inputNames')?.children ?? []) if (n.key) inputNames[Number(n.key)] = n.value ?? val(n, 'val') ?? '';
  for (const i of inputs) if (!inputNames[i.chn] && i.name) inputNames[i.chn] = i.name;
  const timers = (child(y, 'timers')?.children ?? []).map((t, k) => ({ index: Number(t.key ?? k), start: num(t, 'start'), mode: val(t, 'mode') ?? '', swtch: val(t, 'swtch') ?? 'NONE', name: val(t, 'name') ?? '' }));
  const modules = (child(y, 'moduleData')?.children ?? []).map((m, k) => ({ index: Number(m.key ?? k), type: val(m, 'type') ?? '', channelsStart: num(m, 'channelsStart'), channelsCount: num(m, 'channelsCount', 16), failsafeMode: val(m, 'failsafeMode') ?? '' }));
  const channelNames: Record<number, string> = {};
  for (const l of child(y, 'limitData')?.children ?? []) {
    const nm = val(l, 'name');
    if (l.key !== undefined && nm) channelNames[Number(l.key)] = nm;
  }
  return { name: val(child(y, 'header'), 'name') ?? '', mixes, inputs, inputNames, timers, modules, channelNames };
}

const STICKS: Record<string, string> = { Rud: 'Rudder stick (yaw)', Ele: 'Elevator stick (pitch)', Thr: 'Throttle stick', Ail: 'Aileron stick (roll)' };

export function isStickSource(src: string, model?: Model): boolean {
  if (STICKS[src]) return true;
  const m = src.match(/^I(\d+)$/);
  if (m && model) return model.inputs.some((i) => i.chn === +m[1] && !!STICKS[i.srcRaw]);
  return false;
}

export function sourceLabel(src: string, model?: Model, radio?: RadioInfo): string {
  if (STICKS[src]) return STICKS[src];
  let m = src.match(/^I(\d+)$/);
  if (m) {
    const n = +m[1];
    const name = model?.inputNames[n];
    const from = model?.inputs.find((i) => i.chn === n)?.srcRaw;
    return `Input ${name || n + 1}${from && STICKS[from] ? ` (${STICKS[from].replace(/ \(.*\)/, '').toLowerCase()})` : ''}`;
  }
  m = src.match(/^S([A-Z])$/);
  if (m) {
    const sw = radio?.switches.find((s) => s.id === src);
    return `Switch ${src}${sw ? ` (${sw.kind === 'momentary' ? 'button' : sw.kind === '3pos' ? '3-position' : '2-position'})` : ''}`;
  }
  m = src.match(/^ch\((\d+)\)$/i);
  if (m) return `Channel ${+m[1] + 1}`;
  if (src === 'MAX') return 'Fixed value (MAX)';
  if (src === '6POS') return '6-position buttons';
  if (/^(P|S|POT)\d$/i.test(src)) return `Knob/slider ${src}`;
  return src;
}

/** "SA2" -> "SA down", "!SB0" -> "not SB up", "L1" -> "logical switch L1". */
export function switchPosLabel(sw: string, radio?: RadioInfo): string {
  if (!sw || sw === 'NONE') return 'always';
  if (sw === 'ON') return 'on';
  const not = sw.startsWith('!');
  const s = not ? sw.slice(1) : sw;
  const m = s.match(/^(S[A-Z])([0-2])$/);
  let out = s;
  if (m) {
    const kind = radio?.switches.find((x) => x.id === m[1])?.kind;
    const pos = kind === 'momentary' ? ['released', 'pressed', 'pressed'] : ['up', 'middle', 'down'];
    out = `${m[1]} ${pos[+m[2]]}`;
  } else if (/^L\d+$/.test(s)) out = `logical switch ${s}`;
  return not ? `not ${out}` : out;
}

/** Channel output in µs as CRSF/ELRS sends it (±100% -> 988..2012). */
export const pctToUs = (pct: number) => Math.round(1500 + (Math.max(-150, Math.min(150, pct)) * 512) / 100);

export interface Position {
  label: string;
  us: number;
}

/** What a switch-driven channel sends at each position, when it is a simple one-mix channel. */
export function channelPositions(model: Model, ch: number, radio?: RadioInfo): Position[] | undefined {
  const mixes = model.mixes.filter((m) => m.destCh === ch);
  if (mixes.length !== 1) return undefined;
  const m = mixes[0];
  if (m.swtch !== 'NONE' || m.curveType !== 0) return undefined;
  const sw = m.srcRaw.match(/^S[A-Z]$/) ? radio?.switches.find((s) => s.id === m.srcRaw) : undefined;
  if (!m.srcRaw.match(/^S[A-Z]$/)) return m.srcRaw === 'MAX' ? [{ label: 'always', us: pctToUs(m.weight + m.offset) }] : undefined;
  const kind = sw?.kind ?? '3pos';
  const pts: Array<[string, number]> = kind === '3pos' ? [['up', -100], ['middle', 0], ['down', 100]] : kind === 'momentary' ? [['released', -100], ['pressed', 100]] : [['up', -100], ['down', 100]];
  return pts.map(([label, p]) => ({ label: `${m.srcRaw} ${label}`, us: pctToUs((p * m.weight) / 100 + m.offset) }));
}

// ---------------- Edits ----------------

export type ModelEdit =
  | { kind: 'mixSource'; mix: number; src: string }
  | { kind: 'mixWeight'; mix: number; weight: number }
  | { kind: 'addMix'; ch: number; src: string }
  | { kind: 'removeMix'; mix: number }
  | { kind: 'inputWeight'; input: number; weight: number }
  | { kind: 'inputExpo'; input: number; expo: number }
  | { kind: 'timerSwitch'; timer: number; swtch: string }
  | { kind: 'timerStart'; timer: number; seconds: number }
  | { kind: 'modelName'; name: string };

const SRC_OK = /^(I\d{1,2}|Rud|Ele|Thr|Ail|S[A-Z]|MAX|6POS|ch\(\d{1,2}\)|[PS]\d|POT\d)$/;
const SW_OK = /^!?(NONE|ON|S[A-Z][0-2]|L\d{1,2})$/;

export function describeEdit(e: ModelEdit, model: Model, radio?: RadioInfo): string {
  switch (e.kind) {
    case 'mixSource': {
      const m = model.mixes[e.mix];
      return `CH${m.destCh + 1}: ${sourceLabel(m.srcRaw, model, radio)} -> ${sourceLabel(e.src, model, radio)}`;
    }
    case 'mixWeight': return `CH${model.mixes[e.mix].destCh + 1} weight: ${model.mixes[e.mix].weight}% -> ${e.weight}%`;
    case 'addMix': return `CH${e.ch + 1}: new mix from ${sourceLabel(e.src, model, radio)}`;
    case 'removeMix': return `CH${model.mixes[e.mix].destCh + 1}: remove the mix from ${sourceLabel(model.mixes[e.mix].srcRaw, model, radio)}`;
    case 'inputWeight': return `${inputName(model, e.input)} rate (weight): ${model.inputs[e.input].weight}% -> ${e.weight}%`;
    case 'inputExpo': return `${inputName(model, e.input)} expo: ${model.inputs[e.input].expo ?? 0}% -> ${e.expo}%`;
    case 'timerSwitch': return `Timer ${e.timer + 1} switch: ${switchPosLabel(model.timers.find((t) => t.index === e.timer)?.swtch ?? 'NONE', radio)} -> ${switchPosLabel(e.swtch, radio)}`;
    case 'timerStart': return `Timer ${e.timer + 1} countdown: ${fmtTime(model.timers.find((t) => t.index === e.timer)?.start ?? 0)} -> ${fmtTime(e.seconds)}`;
    case 'modelName': return `Model name: "${model.name}" -> "${e.name}"`;
  }
}

const inputName = (model: Model, i: number) => {
  const inp = model.inputs[i];
  return `Input ${model.inputNames[inp.chn] || inp.name || inp.chn + 1}`;
};
export const fmtTime = (s: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'off (counts up)');

/** Problems that stop an edit list from being written. Warnings are returned separately. */
/** opts.unlockSticks: allow changing CH1-4 (some radios use another channel order); a warning instead of a stop. */
export function checkEdits(model: Model, edits: ModelEdit[], opts: { unlockSticks?: boolean } = {}): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const e of edits) {
    if (e.kind === 'mixSource' || e.kind === 'mixWeight' || e.kind === 'removeMix') {
      const m = model.mixes[e.mix];
      if (!m) { errors.push('A mix line no longer exists. Reload the model.'); continue; }
      if (m.destCh < 4 && e.kind !== 'mixWeight') {
        if (opts.unlockSticks) warnings.push(`CH${m.destCh + 1} is a stick channel. Check every stick moves the right thing on the Receiver tab before you arm.`);
        else errors.push(`CH${m.destCh + 1} is a stick channel (roll, pitch, throttle or yaw). Tick "Unlock stick channels" first if your radio really needs this.`);
      }
      if (e.kind === 'mixSource' && !SRC_OK.test(e.src)) errors.push(`"${e.src}" isn't a source the app knows.`);
      if (e.kind === 'mixWeight' && (e.weight < -100 || e.weight > 100 || !Number.isInteger(e.weight))) errors.push('Mix weight must be a whole number from -100 to 100.');
      if (e.kind === 'mixWeight' && m.destCh < 4) warnings.push(`CH${m.destCh + 1} is a stick channel: changing its weight changes how far the stick reaches. Usually leave it at 100%.`);
    } else if (e.kind === 'addMix') {
      if (e.ch < 4 || e.ch > 15) errors.push('New mixes can go on CH5 to CH16 only.');
      if (!SRC_OK.test(e.src)) errors.push(`"${e.src}" isn't a source the app knows.`);
      if (model.mixes.length === 0) errors.push('This model has no mixes to copy the format from. Set it up on the radio first.');
    } else if (e.kind === 'inputWeight' || e.kind === 'inputExpo') {
      const i = model.inputs[e.input];
      if (!i) { errors.push('An input line no longer exists. Reload the model.'); continue; }
      const v = e.kind === 'inputWeight' ? e.weight : e.expo;
      const [lo, hi] = e.kind === 'inputWeight' ? [0, 100] : [0, 100];
      if (!Number.isInteger(v) || v < lo || v > hi) errors.push(`${e.kind === 'inputWeight' ? 'Rate' : 'Expo'} must be a whole number from ${lo} to ${hi}.`);
      if (e.kind === 'inputExpo' && i.curveType !== 1 && i.curveType !== 0) errors.push(`${inputName(model, e.input)} uses a custom curve on the radio. Change it there.`);
      if (e.kind === 'inputWeight' && i.srcRaw === 'Thr' && e.weight !== 100) warnings.push('Throttle rate below 100% means you can never reach full throttle. Usually leave throttle at 100%.');
      if (e.kind === 'inputWeight' && e.weight < 100 && i.srcRaw !== 'Thr') warnings.push('With Betaflight, leave radio rates at 100% and set rates in Betaflight instead. Lower radio rates cut your maximum spin rate.');
      if (e.kind === 'inputExpo' && e.expo > 0) warnings.push('With Betaflight, radio expo stacks on top of Betaflight expo. Most pilots keep radio expo at 0 and use Betaflight rates.');
    } else if (e.kind === 'timerSwitch') {
      if (!SW_OK.test(e.swtch)) errors.push(`"${e.swtch}" isn't a switch position the app knows.`);
      if (!model.timers.some((t) => t.index === e.timer)) errors.push(`Timer ${e.timer + 1} isn't in this model.`);
    } else if (e.kind === 'timerStart') {
      if (!Number.isInteger(e.seconds) || e.seconds < 0 || e.seconds > 3600) errors.push('Timer must be 0 to 60 minutes.');
      if (!model.timers.some((t) => t.index === e.timer)) errors.push(`Timer ${e.timer + 1} isn't in this model.`);
    } else if (e.kind === 'modelName') {
      if (!/^[A-Za-z0-9 _\-.]{1,15}$/.test(e.name)) errors.push('Model name: 1 to 15 letters, numbers, spaces, - _ or .');
    }
  }
  return { errors, warnings };
}

function setScalar(lines: string[], node: YNode | undefined, value: string | number, quote?: boolean): boolean {
  if (!node || node.value === undefined && node.children.length) return false;
  const q = quote ?? node.quoted;
  const text = q ? `"${String(value).replace(/"/g, '\\"')}"` : String(value);
  const before = lines[node.line];
  lines[node.line] = before.replace(/^(\s*(?:-\s+)?(?:"[^"]*"|[^:]+):)(\s*).*$/, (_a, k, sp) => `${k}${sp || ' '}${text}`);
  return lines[node.line] !== before || String(node.value) === String(value);
}

const nl = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');

/** Applies edits and returns the new file text. Throws on anything it can't do cleanly. */
export function applyModelEdits(text: string, edits: ModelEdit[]): string {
  const eol = nl(text);
  let lines = text.split(/\r?\n/);
  let y = parseYaml(text);
  const mixItems = () => child(y, 'mixData')?.children ?? [];
  const inputItems = () => child(y, 'expoData')?.children ?? [];
  const timerNode = (t: number) => child(y, 'timers')?.children.find((n, k) => Number(n.key ?? k) === t);
  const fail = (msg: string) => {
    throw new Error(msg);
  };

  // 1. Value edits (line count stays the same).
  for (const e of edits) {
    let ok = true;
    if (e.kind === 'mixSource') ok = setScalar(lines, child(mixItems()[e.mix], 'srcRaw'), e.src);
    else if (e.kind === 'mixWeight') ok = setScalar(lines, child(mixItems()[e.mix], 'weight'), e.weight);
    else if (e.kind === 'inputWeight') ok = setScalar(lines, child(inputItems()[e.input], 'weight'), e.weight);
    else if (e.kind === 'inputExpo') {
      const c = child(inputItems()[e.input], 'curve');
      ok = setScalar(lines, child(c, 'type'), e.expo === 0 && num(c, 'type') === 0 ? 0 : 1) && setScalar(lines, child(c, 'value'), e.expo);
    } else if (e.kind === 'timerSwitch') ok = setScalar(lines, child(timerNode(e.timer), 'swtch'), e.swtch, true);
    else if (e.kind === 'timerStart') ok = setScalar(lines, child(timerNode(e.timer), 'start'), e.seconds);
    else if (e.kind === 'modelName') ok = setScalar(lines, child(child(y, 'header'), 'name'), e.name, true);
    else continue;
    if (!ok) fail(`Couldn't find where to make this change in the model file (${e.kind}). Nothing was written.`);
  }

  // 2. Removals, last first so earlier line numbers stay right.
  const removals = edits.filter((e): e is Extract<ModelEdit, { kind: 'removeMix' }> => e.kind === 'removeMix').sort((a, b) => b.mix - a.mix);
  for (const e of removals) {
    const it = mixItems()[e.mix];
    if (!it) fail('A mix line no longer exists. Nothing was written.');
    lines.splice(it.line, it.end - it.line);
    y = parseYaml(lines.join('\n'));
  }

  // 3. Additions: copy an existing mix block so the format matches what this EdgeTX wrote.
  for (const e of edits) {
    if (e.kind !== 'addMix') continue;
    const items = mixItems();
    if (!items.length) fail('No mix to copy the format from. Nothing was written.');
    const tpl = items.find((n) => /^S[A-Z]$/.test(val(n, 'srcRaw') ?? '')) ?? items[items.length - 1];
    const block = lines.slice(tpl.line, tpl.end);
    const sub = parseYaml(block.join('\n'));
    const item = sub.children[0];
    const set = (key: string, v: string | number, quote?: boolean) => {
      const n = child(item, key);
      if (n) setScalar(block, n, v, quote);
    };
    set('destCh', e.ch);
    set('srcRaw', e.src);
    set('weight', 100);
    set('offset', 0);
    set('swtch', 'NONE', true);
    set('name', '', true);
    set('mltpx', 'ADD');
    set('carryTrim', 0);
    const cv = child(item, 'curve');
    if (cv) {
      if (child(cv, 'type')) setScalar(block, child(cv, 'type'), 0);
      if (child(cv, 'value')) setScalar(block, child(cv, 'value'), 0);
    }
    for (const k of ['delayUp', 'delayDown', 'speedUp', 'speedDown']) set(k, 0);
    if (!child(item, 'destCh') || !child(item, 'srcRaw')) fail("This model's mix lines don't look like EdgeTX's usual format. Nothing was written.");
    // Insert after the last mix that goes to this channel or a lower one.
    let at = items[0].line;
    for (const n of items) if (num(n, 'destCh') <= e.ch) at = n.end;
    lines.splice(at, 0, ...block);
    y = parseYaml(lines.join('\n'));
  }
  return lines.join(eol);
}

// ---------------- Cross-check with Betaflight ----------------

export interface BfAux {
  modeId: number;
  channel: number; // 0 = AUX1
  start: number;
  end: number;
}

export interface BfVtx {
  auxChannel: number;
  start: number;
  end: number;
  power: number;
}

export interface CrossRow {
  ch: number; // 0-based radio channel
  aux: number; // 1-based AUX number
  source: string;
  uses: string[];
  positions?: Array<{ label: string; us: number; active: string[] }>;
}

export interface CrossCheck {
  rows: CrossRow[];
  problems: Array<{ level: 'stop' | 'warn' | 'info'; text: string }>;
}

const inRange = (us: number, s: number, e: number) => us >= s && us <= e;

/**
 * Betaflight AUX1 is radio CH5 (the first four channels are sticks, whatever `map` says).
 * ELRS sends CH5 as the arm channel: in Hybrid switch mode it only has two positions.
 */
export function crossCheck(model: Model, radio: RadioInfo | undefined, aux: BfAux[], vtx: BfVtx[], modeNames: Record<number, string>): CrossCheck {
  const problems: CrossCheck['problems'] = [];
  const rows: CrossRow[] = [];
  const used = new Set<number>([...aux.filter((a) => a.end > a.start).map((a) => a.channel), ...vtx.filter((v) => v.end > v.start).map((v) => v.auxChannel)]);
  const mixCh = new Set(model.mixes.map((m) => m.destCh));
  for (let ch = 4; ch < 16; ch++) {
    const a = ch - 4;
    if (!used.has(a) && !mixCh.has(ch)) continue;
    const mixes = model.mixes.filter((m) => m.destCh === ch);
    const source = mixes.length ? mixes.map((m) => sourceLabel(m.srcRaw, model, radio) + (m.swtch !== 'NONE' ? ` (only when ${switchPosLabel(m.swtch, radio)})` : '')).join(' + ') : 'nothing (sits at the middle, 1500)';
    const here = aux.filter((x) => x.channel === a && x.end > x.start);
    const vt = vtx.filter((x) => x.auxChannel === a && x.end > x.start);
    const uses = [
      ...here.map((x) => `${modeNames[x.modeId] ?? `mode ${x.modeId}`} ${x.start}-${x.end}`),
      ...vt.map((x) => `VTX power level ${x.power} ${x.start}-${x.end}`),
    ];
    const pos = channelPositions(model, ch, radio)?.map((p) => ({
      ...p,
      active: [...here.filter((x) => inRange(p.us, x.start, x.end)).map((x) => modeNames[x.modeId] ?? `mode ${x.modeId}`), ...vt.filter((x) => inRange(p.us, x.start, x.end)).map((x) => `VTX power ${x.power}`)],
    }));
    rows.push({ ch, aux: a + 1, source, uses, positions: pos });

    const names = here.map((x) => modeNames[x.modeId] ?? `mode ${x.modeId}`);
    if (!mixes.length && uses.length) {
      const always = here.filter((x) => inRange(1500, x.start, x.end)).map((x) => modeNames[x.modeId]);
      problems.push({
        level: always.includes('ARM') ? 'stop' : 'warn',
        text: `Betaflight uses AUX${a + 1} (CH${ch + 1}) for ${uses.join(', ')}, but this model sends nothing on CH${ch + 1}. It sits at 1500${always.length ? `, so ${always.join(', ')} would be ON all the time` : ', so those never switch'}.`,
      });
    }
    if (mixes.some((m) => isStickSource(m.srcRaw, model)) && uses.length) problems.push({ level: 'stop', text: `CH${ch + 1} (AUX${a + 1}) is driven by a stick, but Betaflight uses it for ${uses.join(', ')}.` });
    if (names.includes('ARM') && mixes.some((m) => radio?.switches.find((s) => s.id === m.srcRaw)?.kind === 'momentary'))
      problems.push({ level: 'warn', text: `ARM is on a push button (${mixes[0].srcRaw}). The quad disarms when you let go. Use a 2-position switch for ARM.` });
    const stuck = pos && pos.length > 1 ? [...new Set(names)].filter((nm) => nm !== 'ARM' && pos.every((p) => p.active.includes(nm))) : [];
    if (stuck.length) problems.push({ level: 'warn', text: `CH${ch + 1} (AUX${a + 1}): ${stuck.join(', ')} is on in every switch position, so you can't turn it off.` });
    if (pos && names.includes('ARM') && !pos.some((p) => p.active.includes('ARM'))) problems.push({ level: 'stop', text: `CH${ch + 1} (AUX1): no switch position reaches the ARM range, so the quad can't arm.` });
  }
  const arm = aux.find((x) => x.modeId === 0 && x.end > x.start);
  if (arm && arm.channel !== 0) problems.push({ level: 'warn', text: `ARM is on AUX${arm.channel + 1}. ExpressLRS expects ARM on AUX1 (CH5): that channel is sent with every packet and tells the receiver the quad is armed.` });
  const ch5 = model.mixes.filter((m) => m.destCh === 4);
  const sw5 = radio?.switches.find((s) => s.id === ch5[0]?.srcRaw);
  if (ch5.length === 1 && sw5?.kind === '3pos') problems.push({ level: 'info', text: `CH5 (AUX1) is on a 3-position switch. In ExpressLRS "Hybrid" switch mode CH5 only has two positions (on/off), so the middle won't be seen.` });
  const srcCount = new Map<string, number[]>();
  for (const m of model.mixes) if (/^S[A-Z]$/.test(m.srcRaw) && m.destCh >= 4) srcCount.set(m.srcRaw, [...(srcCount.get(m.srcRaw) ?? []), m.destCh]);
  for (const [s, chs] of srcCount) if (new Set(chs).size > 1) problems.push({ level: 'info', text: `Switch ${s} drives more than one channel (${[...new Set(chs)].map((c) => `CH${c + 1}`).join(', ')}). Fine if you meant it.` });
  if (!problems.length) problems.push({ level: 'info', text: 'Radio channels and Betaflight modes line up. Nothing to fix.' });
  return { rows, problems };
}

/** Rows whose source changed between two versions of a model, in plain words. */
export function remapNotes(before: CrossCheck, after: CrossCheck): string[] {
  const out: string[] = [];
  for (const a of after.rows) {
    const b = before.rows.find((r) => r.ch === a.ch);
    if (b && b.source !== a.source && a.uses.length) out.push(`AUX${a.aux} (CH${a.ch + 1}) was ${b.source}, now ${a.source}. That moves: ${a.uses.join(', ')}.`);
    if (!b && a.uses.length) out.push(`AUX${a.aux} (CH${a.ch + 1}) now comes from ${a.source}: ${a.uses.join(', ')}.`);
  }
  return out;
}

// ---------------- Ready-to-show view for the Radio tab ----------------

export interface ModelView {
  name: string;
  mixes: Array<{ index: number; ch: number; src: string; label: string; weight: number; when: string; stick: boolean }>;
  inputs: Array<{ index: number; name: string; src: string; weight: number; expo: number | undefined; custom: boolean }>;
  timers: Array<{ index: number; name: string; start: number; startLabel: string; swtch: string; swLabel: string }>;
  modules: Array<{ index: number; where: string; type: string; isElrs: boolean; channels: string }>;
  sources: Array<{ id: string; label: string }>;
  switchPositions: Array<{ id: string; label: string }>;
  cross: CrossCheck;
}

export function modelView(model: Model, radio: RadioInfo | undefined, aux: BfAux[], vtx: BfVtx[], modeNames: Record<number, string>): ModelView {
  const sw = radio?.switches.length ? radio.switches : [...new Set(model.mixes.map((m) => m.srcRaw).filter((s) => /^S[A-Z]$/.test(s)))].sort().map((id) => ({ id, kind: '3pos' as SwitchKind }));
  const extra = [...new Set(model.mixes.map((m) => m.srcRaw))].filter((s) => !sw.some((x) => x.id === s) && !/^I\d+$/.test(s) && !STICKS[s]);
  const sources = [...sw.map((s) => s.id), ...extra, ...(extra.includes('MAX') ? [] : ['MAX'])].map((id) => ({ id, label: sourceLabel(id, model, radio) }));
  const switchPositions = [{ id: 'NONE', label: 'always (no switch)' }];
  for (const s of sw) {
    const n = s.kind === '3pos' ? 3 : 2;
    for (let p = 0; p < n; p++) {
      const id = `${s.id}${s.kind === '3pos' ? p : p * 2}`;
      switchPositions.push({ id, label: switchPosLabel(id, radio) });
    }
  }
  return {
    name: model.name,
    mixes: model.mixes.map((m) => ({ index: m.index, ch: m.destCh, src: m.srcRaw, label: sourceLabel(m.srcRaw, model, radio), weight: m.weight, when: m.swtch === 'NONE' ? '' : switchPosLabel(m.swtch, radio), stick: m.destCh < 4 || isStickSource(m.srcRaw, model) })),
    inputs: model.inputs.map((i) => ({ index: i.index, name: model.inputNames[i.chn] || i.name || `Input ${i.chn + 1}`, src: sourceLabel(i.srcRaw, model, radio), weight: i.weight, expo: i.expo, custom: i.curveType !== 0 && i.curveType !== 1 })),
    timers: model.timers.map((t) => ({ index: t.index, name: t.name || `Timer ${t.index + 1}`, start: t.start, startLabel: fmtTime(t.start), swtch: t.swtch, swLabel: switchPosLabel(t.swtch, radio) })),
    modules: model.modules.filter((m) => m.type && m.type !== 'TYPE_NONE').map((m) => ({ index: m.index, where: m.index === 0 ? 'Internal' : 'External', type: m.type.replace(/^TYPE_/, ''), isElrs: /CROSSFIRE|ELRS/i.test(m.type), channels: `CH${m.channelsStart + 1}-${m.channelsStart + m.channelsCount}` })),
    sources,
    switchPositions,
    cross: crossCheck(model, radio, aux, vtx, modeNames),
  };
}
