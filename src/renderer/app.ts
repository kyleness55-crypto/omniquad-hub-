// OmniQuad Hub renderer (a classic script, no modules, so it loads from file:// in Electron).
// Talks to the main process only through window.omni (see preload).

interface Problem { level: 'stop' | 'warn'; message: string }
interface Identity {
  version?: { firmware: string; target: string; version: string; boardName?: string; mspApi?: string };
  status: { cpuLoadPercent?: number; voltage?: number; cellCount?: number; batteryState?: string; armingDisableFlags: string[] };
  profile?: number;
  problems: Problem[];
  readOnly: boolean;
  summary: string;
}
interface AppState { mode: 'betaflight' | 'esc' | 'disconnected'; port?: string; unsaved: boolean; identity?: Identity; version: string }
interface Policy { verdict: 'allow' | 'confirm' | 'deny'; reason?: string }
type ConnectResult = { ok: boolean; mode?: string; reason?: string; message?: string; escCount?: number; battery?: { cellCount: number; voltage: number }; backupPath?: string; identity?: Identity };

interface BackupInfo { name: string; at: string; size: number; automatic: boolean }
interface Change { scope: string; key: string; kind: 'changed' | 'added' | 'removed'; from?: string; to?: string; text: string }
interface JournalEntry { at: string; kind: string; text: string; file?: string }
interface BuyLink { store: string; url: string; priceUsd?: [number, number]; checked?: string; note?: string }
interface Part { id: string; category: string; brand: string; model: string; owned?: boolean; weightG?: number; specs: Record<string, unknown>; links?: BuyLink[]; notes?: string; source: string; verified: boolean }
interface FitItem { level: 'ok' | 'no' | 'check'; message: string }
interface Totals { knownWeightG: number; missingWeight: string[]; allUpWeightG?: number; maxThrustG?: number; thrustToWeight?: number }
interface PartsView { lib: { updated: string; parts: Part[] }; totals: Totals; fits: Record<string, FitItem[]> }
interface HomeView { lastBackup?: BackupInfo; backupCount: number; logCount: number; recent: JournalEntry[]; totals: Totals; attention: Array<{ level: string; text: string }> }
interface TuneMeta { min?: number; max?: number; options?: string[]; locked: boolean; scope?: string }
interface TuneSection { id: string; title: string; tab: 'pid' | 'rates' | 'filters'; fields: Array<{ name: string; label: string; help?: string }>; note?: string }
interface TuneLayout { columns: Array<{ key: string; label: string }>; table: string[][]; sections: TuneSection[]; meta: Record<string, TuneMeta> }
interface ImportResult { file: string; kind: string; savedAs?: string }

interface Window {
    omni: {
      state(): Promise<AppState>;
      connect(mode: string): Promise<{ result: ConnectResult; state: AppState }>;
      switchMode(mode: string, discardUnsaved?: boolean): Promise<{ result: ConnectResult; state: AppState }>;
      disconnect(): Promise<AppState>;
      run(line: string, confirmed?: boolean): Promise<{ policy: Policy; output?: string; state: AppState }>;
      openBackups(): Promise<string>;
      tuneLayout(): Promise<TuneLayout>;
      tuneRead(): Promise<{ values: Record<string, string>; activeProfile: number }>;
      tuneApply(current: Record<string, string>, edited: Record<string, string>): Promise<{ applied: string[]; errors: string[]; state: AppState }>;
      backups(): Promise<BackupInfo[]>;
      readBackup(name: string): Promise<string>;
      compare(older: string, newer: string): Promise<{ changes: Change[]; cli: string }>;
      logs(): Promise<Array<{ name: string; size: number; at: string }>>;
      journal(): Promise<JournalEntry[]>;
      addNote(text: string): Promise<void>;
      importFiles(): Promise<ImportResult[]>;
      parts(): Promise<PartsView>;
      openLink(url: string): Promise<void>;
      home(): Promise<HomeView>;
      installUpdate(): Promise<{ ok: boolean; message?: string }>;
      onUpdateAvailable(cb: (info: { version: string }) => void): void;
    };
}

// Same tab order as Betaflight Configurator, plus the OmniQuad extras.
const TABS: Array<{ id: string; label: string; phase?: string; isNew?: boolean } | 'sep'> = [
  { id: 'home', label: 'Home', isNew: true },
  'sep',
  { id: 'setup', label: 'Setup' },
  { id: 'ports', label: 'Ports', phase: 'a later update' },
  { id: 'configuration', label: 'Configuration', phase: 'a later update' },
  { id: 'power', label: 'Power & Battery', phase: 'a later update' },
  { id: 'failsafe', label: 'Failsafe', phase: 'a later update' },
  { id: 'pid', label: 'PID Tuning' },
  { id: 'receiver', label: 'Receiver', phase: 'a later update' },
  { id: 'modes', label: 'Modes', phase: 'a later update' },
  { id: 'motors', label: 'Motors', phase: 'a later update' },
  { id: 'osd', label: 'OSD', phase: 'a later update' },
  { id: 'blackbox', label: 'Blackbox', phase: 'phase 4' },
  { id: 'cli', label: 'CLI' },
  'sep',
  { id: 'logs', label: 'Logs', isNew: true },
  { id: 'esc', label: 'ESC', isNew: true },
  { id: 'backups', label: 'Backups', isNew: true },
  { id: 'journal', label: 'Journal', isNew: true },
  { id: 'build', label: 'Build & Parts', isNew: true },
];

let state: AppState = { mode: 'disconnected', unsaved: false, version: '' };
let lastResult: ConnectResult | undefined;
let activeTab = 'home';
let busy = false;
const cliLog: string[] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function renderTabs() {
  const nav = $('tabs');
  nav.innerHTML = '';
  for (const t of TABS) {
    if (t === 'sep') {
      nav.appendChild(Object.assign(document.createElement('div'), { className: 'sep' }));
      continue;
    }
    const b = document.createElement('button');
    b.textContent = t.label;
    b.className = (t.id === activeTab ? 'active ' : '') + (t.isNew ? 'new' : '');
    b.onclick = () => {
      activeTab = t.id;
      render();
    };
    nav.appendChild(b);
  }
}

function renderTopbar() {
  const on = state.mode !== 'disconnected';
  const btn = $<HTMLButtonElement>('connect-btn');
  btn.textContent = busy ? 'Working…' : on ? 'Disconnect' : 'Connect';
  btn.className = 'connect-btn' + (on ? ' on' : '');
  btn.disabled = busy;
  const st = $('conn-status');
  st.textContent = on ? `${state.mode === 'esc' ? 'ESC mode' : 'Betaflight'} on ${state.port ?? ''}` : 'Disconnected';
  st.className = 'status' + (on ? ' on' : '');
  const sel = $<HTMLSelectElement>('mode');
  if (on) sel.value = state.mode;
}

function problemsHtml(problems: Problem[]): string {
  if (!problems.length) return '<div class="ok">Everything looks right.</div>';
  return problems.map((p) => `<div class="problem ${p.level}">${p.level === 'stop' ? 'Stopped: ' : ''}${esc(p.message)}</div>`).join('');
}

function setupTab(): string {
  if (state.mode === 'esc') return `<h2>Setup</h2><div class="card">The FC is in ESC mode. Switch the mode to Betaflight to see the Setup tab.</div>`;
  const id = state.identity ?? lastResult?.identity;
  if (!id) {
    const msg = lastResult && !lastResult.ok ? `<div class="problem stop">${esc(lastResult.message ?? '')}</div>` : '';
    return `<h2>Setup</h2>${msg}
      <div class="card"><h3>Before you connect</h3>
      <ol><li>Take the props off.</li><li>Plug the <b>battery in first</b>, then the USB cable. (Battery after USB makes the FC read 1S.)</li>
      <li>Close Betaflight Configurator, ESC Configurator and the SpeedyBee app.</li><li>Pick a mode and click <b>Connect</b>.</li></ol></div>`;
  }
  const v = id.version;
  const s = id.status;
  return `<h2>Setup</h2>
    <div class="card"><h3>${esc(id.summary)}</h3>${problemsHtml(id.problems)}</div>
    <div class="card"><h3>Flight controller</h3><table class="kv">
      <tr><td>Board</td><td>${esc(v?.boardName ?? '?')}</td></tr>
      <tr><td>Firmware</td><td>${esc(v ? `${v.firmware} ${v.version} (${v.target})` : '?')}</td></tr>
      <tr><td>Battery</td><td>${s.voltage !== undefined ? `${s.voltage.toFixed(2)} V, ${s.cellCount}S, ${esc(s.batteryState ?? '')}` : '?'}</td></tr>
      <tr><td>Active profile</td><td>${id.profile ?? '?'}${id.profile === 0 ? ' (your 6S profile)' : ''}</td></tr>
      <tr><td>CPU load</td><td>${s.cpuLoadPercent ?? '?'}%</td></tr>
      <tr><td>Arming blocked by</td><td>${esc(s.armingDisableFlags.join(', ') || 'nothing')}</td></tr>
      <tr><td>Access</td><td>${id.readOnly ? 'Read only' : 'Read and write (with your confirm for save)'}</td></tr>
    </table></div>
    <div class="card"><h3>Backup</h3>
      <p>${lastResult?.backupPath ? `Saved your <code>diff all</code> to ${esc(lastResult.backupPath)}` : 'A backup is saved every time you connect.'}</p>
      <button id="open-backups">Open backups folder</button></div>`;
}

function escTab(): string {
  if (state.mode === 'esc' && lastResult?.ok && lastResult.mode === 'esc') {
    return `<h2>ESC</h2><div class="card"><h3>ESC mode active</h3>
      <p>Found <b>${lastResult.escCount}</b> ESCs. Battery at ${lastResult.battery?.voltage.toFixed(2)} V.</p>
      <p class="muted">Reading firmware, settings and startup songs arrives in phase 5. Switch back to Betaflight mode when done: the app reboots the FC for you.</p></div>`;
  }
  return `<h2>ESC</h2><div class="card"><p>Pick <b>ESC</b> mode at the top and connect (props off, battery in). The FC hands control to the ESCs until it reboots, so the app handles that switch for you.</p>
    <p class="muted">Firmware read, settings and startup songs arrive in phase 5.</p></div>`;
}

function cliTab(): string {
  return `<h2>CLI</h2>
    <p class="muted">Same commands as Betaflight's CLI. Your locked settings are refused, and save asks for a confirm.</p>
    <div id="cli-out" class="cli-out">${cliLog.join('\n')}</div>
    <div class="cli-in"><input id="cli-line" placeholder="${state.mode === 'betaflight' ? 'Type a command, e.g. get rpm_filter' : 'Connect in Betaflight mode first'}" ${state.mode === 'betaflight' ? '' : 'disabled'}>
    <button id="cli-send" ${state.mode === 'betaflight' ? '' : 'disabled'}>Send</button></div>`;
}

function placeholder(label: string, phase?: string): string {
  return `<h2>${esc(label)}</h2><div class="card"><p class="muted">This tab arrives in ${esc(phase ?? 'a later update')}.</p></div>`;
}

function render() {
  renderTabs();
  renderTopbar();
  const tab = TABS.find((t) => t !== 'sep' && t.id === activeTab) as { id: string; label: string; phase?: string };
  const asyncTabs: Record<string, () => Promise<string>> = { pid: pidTab, home: homeTab, backups: backupsTab, journal: journalTab, build: buildTab, logs: logsTab };
  if (asyncTabs[tab.id]) {
    const want = tab.id;
    $('content').innerHTML = `<h2>${esc(tab.label)}</h2><p class="muted">Loading…</p>`;
    asyncTabs[tab.id]()
      .then((html) => {
        if (activeTab !== want) return;
        $('content').innerHTML = html;
        wireLibrary();
        wireTune();
      })
      .catch((err) => {
        if (activeTab === want) $('content').innerHTML = `<h2>${esc(tab.label)}</h2><div class="problem stop">${esc(String(err?.message ?? err))}</div>`;
      });
    return;
  }
  const html = tab.id === 'setup' ? setupTab() : tab.id === 'esc' ? escTab() : tab.id === 'cli' ? cliTab() : placeholder(tab.label, tab.phase);
  $('content').innerHTML = html;
  document.getElementById('open-backups')?.addEventListener('click', () => window.omni.openBackups());
  const send = document.getElementById('cli-send');
  const input = document.getElementById('cli-line') as HTMLInputElement | null;
  if (send && input) {
    const go = () => runCli(input.value);
    send.addEventListener('click', go);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    input.focus();
    const out = $('cli-out');
    out.scrollTop = out.scrollHeight;
  }
}

// ---------------- PID Tuning (mirrors Configurator: PID / Rateprofile / Filter settings) ----------------

const tune: { layout?: TuneLayout; values?: Record<string, string>; activeProfile?: number; edits: Record<string, string>; sub: 'pid' | 'rates' | 'filters'; msg?: { kind: 'ok' | 'stop'; text: string }; port?: string } = { edits: {}, sub: 'pid' };

function tuneDisabled(name: string): string | undefined {
  const m = tune.layout!.meta[name];
  if (m?.locked) return 'Locked by your rules';
  if (m?.scope === 'profile' && tune.activeProfile !== 0) return `Only profile 0 (6S) may be tuned; profile ${tune.activeProfile} is active`;
  const mode = (tune.edits.simplified_pids_mode ?? tune.values?.simplified_pids_mode ?? 'OFF').toUpperCase();
  const pidCell = /^(p|i|d|d_min|f)_(roll|pitch|yaw)$/.exec(name);
  if (pidCell && mode !== 'OFF' && (pidCell[2] !== 'yaw' || mode === 'RPY')) return 'Set by the sliders (slider mode is on)';
  return undefined;
}

function tuneInput(name: string): string {
  const m = tune.layout!.meta[name] ?? { locked: false };
  const cur = tune.values?.[name];
  const val = tune.edits[name] ?? cur ?? '';
  const dis = tuneDisabled(name);
  const changed = tune.edits[name] !== undefined && tune.edits[name] !== cur ? ' changed' : '';
  const title = esc(`${name}${m.min !== undefined ? ` (${m.min}–${m.max})` : ''}${dis ? ` · ${dis}` : ''}`);
  if (cur === undefined) return `<span class="muted" title="${title}">–</span>`;
  const lock = m.locked ? ' 🔒' : '';
  if (m.options) {
    return `<select class="tune${changed}" data-tune="${esc(name)}" title="${title}" ${dis ? 'disabled' : ''}>${m.options.map((o) => `<option ${o === val.toUpperCase() ? 'selected' : ''}>${o}</option>`).join('')}</select>${lock}`;
  }
  return `<input type="number" class="tune num${changed}" data-tune="${esc(name)}" value="${esc(val)}" ${m.min !== undefined ? `min="${m.min}" max="${m.max}"` : ''} title="${title}" ${dis ? 'disabled' : ''}>${lock}`;
}

function rateSummary(): string {
  const v = { ...tune.values, ...tune.edits };
  if ((v.rates_type ?? '').toUpperCase() !== 'ACTUAL') return '';
  const row = (a: string) => `<tr><td>${a[0].toUpperCase() + a.slice(1)}</td><td>${Number(v[`${a}_rc_rate`]) * 10}°/s</td><td>${Number(v[`${a}_srate`]) * 10}°/s</td><td>${(Number(v[`${a}_expo`]) / 100).toFixed(2)}</td></tr>`;
  return `<table class="list"><tr class="muted"><td></td><td>Center sensitivity</td><td>Max rate</td><td>Expo</td></tr>${['roll', 'pitch', 'yaw'].map(row).join('')}</table>`;
}

async function pidTab(): Promise<string> {
  if (!tune.layout) tune.layout = await window.omni.tuneLayout();
  if (state.mode !== 'betaflight') {
    tune.values = undefined;
    return `<h2>PID Tuning</h2><div class="card"><p>Connect in <b>Betaflight</b> mode to see and change your PIDs, rates and filters.</p></div>`;
  }
  if (!tune.values || tune.port !== state.port) {
    const r = await window.omni.tuneRead();
    tune.values = r.values;
    tune.activeProfile = r.activeProfile;
    tune.port = state.port;
    tune.edits = {};
  }
  const L = tune.layout;
  const subs: Array<[typeof tune.sub, string]> = [['pid', 'PID Settings'], ['rates', 'Rateprofile Settings'], ['filters', 'Filter Settings']];
  const nav = `<div class="subtabs">${subs.map(([id, label]) => `<button data-sub="${id}" class="${tune.sub === id ? 'active' : ''}">${label}</button>`).join('')}</div>`;
  const pidTable = `<div class="card"><h3>PID profile ${tune.activeProfile}${tune.activeProfile === 0 ? ' (6S)' : ''}</h3>
    <table class="pidtable"><tr><th></th>${L.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>
    ${L.table.map((row, i) => `<tr><td>${['Roll', 'Pitch', 'Yaw'][i]}</td>${row.map((n) => `<td>${tuneInput(n)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const sections = L.sections
    .filter((sec) => sec.tab === tune.sub)
    .map((sec) => `<div class="card"><h3>${esc(sec.title)}</h3>${sec.note ? `<p class="muted small-text">${esc(sec.note)}</p>` : ''}
      <table class="kv tunekv">${sec.fields.map((f) => `<tr><td>${esc(f.label)}${f.help ? `<div class="muted small-text">${esc(f.help)}</div>` : ''}</td><td>${tuneInput(f.name)}</td><td class="muted small-text">${esc(f.name)}</td></tr>`).join('')}</table>
      ${sec.id === 'rates' ? rateSummary() : ''}</div>`)
    .join('');
  const nEdits = Object.entries(tune.edits).filter(([k, v]) => tune.values![k] !== v).length;
  const msg = tune.msg ? `<div class="${tune.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(tune.msg.text)}</div>` : '';
  const bar = `<div class="card savebar">${msg}
    <div class="row"><button id="tune-apply" class="primary" ${nEdits ? '' : 'disabled'}>Apply ${nEdits || ''} change${nEdits === 1 ? '' : 's'}</button>
    <button id="tune-discard" ${nEdits ? '' : 'disabled'}>Discard edits</button>
    <button id="tune-reload">Reload from FC</button>
    <button id="tune-save" ${state.unsaved ? '' : 'disabled'}>Save to FC</button>
    <span class="muted small-text">${state.unsaved ? 'Applied but not saved: the FC forgets them on reboot until you Save.' : 'Apply sends changes to the FC; Save keeps them (and reboots it).'}</span></div></div>`;
  return `<h2>PID Tuning</h2>${nav}${tune.sub === 'pid' ? pidTable : ''}${sections}${bar}`;
}

function wireTune() {
  document.querySelectorAll<HTMLElement>('[data-sub]').forEach((b) =>
    b.addEventListener('click', () => {
      tune.sub = b.dataset.sub as typeof tune.sub;
      render();
    }),
  );
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-tune]').forEach((el) =>
    el.addEventListener('change', () => {
      tune.edits[el.dataset.tune!] = el.value;
      tune.msg = undefined;
      render();
    }),
  );
  document.getElementById('tune-discard')?.addEventListener('click', () => {
    tune.edits = {};
    tune.msg = undefined;
    render();
  });
  document.getElementById('tune-reload')?.addEventListener('click', () => {
    tune.values = undefined;
    tune.msg = undefined;
    render();
  });
  document.getElementById('tune-apply')?.addEventListener('click', async () => {
    const r = await window.omni.tuneApply(tune.values!, { ...tune.values!, ...tune.edits });
    state = r.state;
    if (r.errors.length) tune.msg = { kind: 'stop', text: r.errors.join(' ') };
    else {
      tune.msg = { kind: 'ok', text: `Applied: ${r.applied.join(', ')}. Not saved yet.` };
      tune.values = undefined; // re-read so slider-driven numbers show their new values
    }
    render();
  });
  document.getElementById('tune-save')?.addEventListener('click', async () => {
    if (!confirm('Save writes your changes to the FC and reboots it. Go ahead?')) return;
    const r = await window.omni.run('save', true);
    state = r.state;
    tune.values = undefined;
    tune.msg = undefined;
    activeTab = 'setup';
    render();
    alert('Saved. The FC rebooted: click Connect to continue (a new backup is made).');
  });
}

// ---------------- phase 2: home, backups, journal, build, logs ----------------

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
let compareSel: { older?: string; newer?: string } = {};
let compareResult: { changes: Change[]; cli: string } | undefined;
let viewing: { name: string; text: string } | undefined;
let lastImport: ImportResult[] | undefined;

function importReport(): string {
  if (!lastImport) return '';
  if (!lastImport.length) return '';
  const rows = lastImport.map((r) => `<li>${esc(r.file)}: ${r.savedAs ? (r.kind === 'backup' ? 'added to Backups' : 'added to Logs') : r.kind === 'unknown' ? 'not a Betaflight backup or blackbox log, skipped' : 'could not be read'}</li>`);
  return `<div class="card"><h3>Import</h3><ul>${rows.join('')}</ul></div>`;
}

async function homeTab(): Promise<string> {
  const h = await window.omni.home();
  const conn = state.mode === 'disconnected' ? 'Not connected. Props off, battery first, then USB, then <b>Connect</b>.' : esc(state.identity?.summary ?? `Connected in ${state.mode} mode`);
  const att = h.attention.length ? h.attention.map((a) => `<div class="problem ${a.level === 'warn' ? '' : 'info'}">${esc(a.text)}</div>`).join('') : '<div class="ok">Nothing needs your attention.</div>';
  const t = h.totals;
  const weight = t.allUpWeightG ? `${t.allUpWeightG} g all-up, thrust-to-weight ${t.thrustToWeight}:1` : `${t.knownWeightG} g known so far (${t.missingWeight.length} part${t.missingWeight.length === 1 ? '' : 's'} not weighed)`;
  const recent = h.recent.length ? `<table class="list">${h.recent.map((e) => `<tr><td class="muted">${when(e.at)}</td><td>${esc(e.text)}</td></tr>`).join('')}</table>` : '<p class="muted">Nothing yet.</p>';
  return `<h2>Home</h2>
    <div class="card"><h3>Your quad</h3><p>${conn}</p>
      <table class="kv"><tr><td>Build weight</td><td>${weight}</td></tr>
      <tr><td>Last backup</td><td>${h.lastBackup ? `${when(h.lastBackup.at)} (${h.backupCount} saved)` : 'none yet'}</td></tr>
      <tr><td>Blackbox logs</td><td>${h.logCount}</td></tr></table></div>
    <div class="card"><h3>Worth a look</h3>${att}</div>
    <div class="card"><h3>Recent activity</h3>${recent}<p><button data-go="journal">Open Journal</button></p></div>`;
}

async function backupsTab(): Promise<string> {
  const list = await window.omni.backups();
  if (!compareSel.newer && list[0]) compareSel.newer = list[0].name;
  if (!compareSel.older && list[1]) compareSel.older = list[1].name;
  const opts = (sel?: string) => list.map((b) => `<option value="${esc(b.name)}" ${b.name === sel ? 'selected' : ''}>${when(b.at)}${b.automatic ? '' : ' (imported)'}</option>`).join('');
  let cmp = '';
  if (compareResult) {
    const c = compareResult.changes;
    cmp = c.length
      ? `<p>${c.length} change${c.length === 1 ? '' : 's'}:</p><ul class="changes">${c.map((x) => `<li class="${x.kind}">${esc(x.text)}</li>`).join('')}</ul>
         <details><summary>Paste-ready CLI (older → newer)</summary><pre class="cli-out small-pre">${esc(compareResult.cli)}</pre></details>`
      : '<div class="ok">No differences: these two backups have the same settings.</div>';
  }
  const rows = list.length
    ? list.map((b) => `<tr><td>${when(b.at)}</td><td>${b.automatic ? 'On connect' : 'Imported'}</td><td class="muted">${kb(b.size)}</td><td><button class="small" data-view="${esc(b.name)}">View</button></td></tr>`).join('')
    : '<tr><td class="muted">No backups yet. One is saved every time you connect.</td></tr>';
  return `<h2>Backups</h2>
    <p class="muted">Every connect saves a full <code>diff all</code>. Compare any two to see exactly what changed, in plain words.</p>
    ${importReport()}
    <div class="card"><h3>What changed?</h3>
      ${list.length < 2 ? '<p class="muted">You need at least two backups to compare.</p>' : `
      <div class="row">Older <select id="cmp-older">${opts(compareSel.older)}</select> Newer <select id="cmp-newer">${opts(compareSel.newer)}</select> <button id="cmp-go">Compare</button></div>`}
      ${cmp}</div>
    ${viewing ? `<div class="card"><h3>${esc(viewing.name)}</h3><pre class="cli-out small-pre">${esc(viewing.text)}</pre><button id="view-close">Close</button></div>` : ''}
    <div class="card"><h3>Saved backups</h3><table class="list">${rows}</table>
      <p><button id="import-btn">Import backups or logs…</button> <button id="open-backups">Open backups folder</button></p></div>`;
}

const KIND_LABEL: Record<string, string> = { connect: 'Connected', disconnect: 'Disconnected', backup: 'Backup', change: 'Change', save: 'Saved', esc: 'ESC', import: 'Import', note: 'Note', problem: 'Problem' };

async function journalTab(): Promise<string> {
  const entries = await window.omni.journal();
  const rows = entries.length
    ? entries.slice(0, 300).map((e) => `<tr class="j-${esc(e.kind)}"><td class="muted nowrap">${when(e.at)}</td><td><span class="tag">${esc(KIND_LABEL[e.kind] ?? e.kind)}</span></td><td>${esc(e.text)}${e.file ? ` <span class="muted">(${esc(e.file)})</span>` : ''}</td></tr>`).join('')
    : '<tr><td class="muted">Nothing yet. Connecting, changes, saves and imports are noted here automatically.</td></tr>';
  return `<h2>Journal</h2>
    <div class="card"><h3>Add a note</h3><p class="muted">Flights, crashes, how it felt, new props… anything you want to remember next to your changes.</p>
      <div class="row"><input id="note-text" class="grow" placeholder="e.g. Flew 3 packs, roll feels a bit soft on fast turns"><button id="note-add">Add</button></div></div>
    <div class="card"><h3>History</h3><table class="list">${rows}</table></div>`;
}

function partRow(p: Part): string {
  const w = p.weightG !== undefined ? `${p.weightG} g` : typeof p.specs.typicalWeightG === 'number' ? `about ${p.specs.typicalWeightG} g (not weighed)` : '<span class="muted">not known</span>';
  const qty = p.category === 'motor' || p.category === 'prop' ? ' ×4' : '';
  const badge = p.verified ? '<span class="tag good">checked</span>' : '<span class="tag">unconfirmed</span>';
  return `<tr><td class="cat">${esc(p.category)}</td><td><b>${esc(p.brand)} ${esc(p.model)}</b>${qty}${p.notes ? `<div class="muted small-text">${esc(p.notes)}</div>` : ''}</td><td class="nowrap">${w}</td><td>${badge}</td></tr>`;
}

function linksHtml(p: Part): string {
  if (!p.links?.length) return '';
  return p.links
    .map((l) => `<button class="small link" data-link="${esc(l.url)}">${esc(l.store)}${l.priceUsd ? ` $${l.priceUsd[0]}–${l.priceUsd[1]}` : ''}</button>${l.checked ? ` <span class="muted small-text">price checked ${esc(l.checked)}</span>` : ''}`)
    .join(' ');
}

async function buildTab(): Promise<string> {
  const v = await window.omni.parts();
  const owned = v.lib.parts.filter((p) => p.owned);
  const order = ['frame', 'motor', 'prop', 'fc', 'esc', 'stack', 'vtx', 'antenna', 'camera', 'receiver', 'battery', 'radio', 'hardware'];
  owned.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  const t = v.totals;
  const totals = t.allUpWeightG
    ? `<p><b>${t.allUpWeightG} g</b> all-up. Max thrust ${t.maxThrustG} g, thrust-to-weight <b>${t.thrustToWeight}:1</b>.</p>`
    : `<p>${t.knownWeightG} g of known weight. Not weighed yet: ${esc(t.missingWeight.join(', '))}.</p>${t.maxThrustG ? `<p class="muted">Max thrust ${t.maxThrustG} g (4 motors).</p>` : ''}`;
  const frames = v.lib.parts.filter((p) => p.category === 'frame' && !p.owned);
  const fitIcon = (l: string) => (l === 'ok' ? '✔' : l === 'no' ? '✖' : '?');
  const frameCards = frames
    .map((f) => {
      const fits = v.fits[f.id] ?? [];
      const bad = fits.filter((x) => x.level === 'no').length;
      return `<div class="card"><h3>${esc(f.brand)} ${esc(f.model)}</h3>
        ${f.notes ? `<p class="muted">${esc(f.notes)}</p>` : ''}
        <ul class="fits">${fits.map((x) => `<li class="${x.level}">${fitIcon(x.level)} ${esc(x.message)}</li>`).join('')}</ul>
        <p>${bad ? `<b>${bad} part${bad > 1 ? 's' : ''} won't fit as-is.</b> ` : ''}${linksHtml(f)}</p></div>`;
    })
    .join('');
  const hardware = v.lib.parts.filter((p) => p.category === 'hardware' && !p.owned);
  return `<h2>Build & Parts</h2>
    <p class="muted">Your quad's parts and how they'd fit other frames. Prices are typical, not live. The 3D build viewer comes in a later update.</p>
    <div class="card"><h3>Your quad now</h3><table class="list parts">${owned.map(partRow).join('')}</table>${totals}</div>
    <h2 class="sub">Frame upgrade candidates</h2>
    ${frameCards}
    ${hardware.length ? `<div class="card"><h3>Handy extras</h3><table class="list parts">${hardware.map((p) => partRow(p).replace('</td></tr>', `</td><td>${linksHtml(p)}</td></tr>`)).join('')}</table></div>` : ''}
    <p class="muted small-text">Parts list updated ${esc(v.lib.updated)}.</p>`;
}

async function logsTab(): Promise<string> {
  const logs = await window.omni.logs();
  const rows = logs.length
    ? logs.map((l) => `<tr><td>${esc(l.name)}</td><td class="muted">${kb(l.size)}</td><td class="muted">${when(l.at)}</td></tr>`).join('')
    : '<tr><td class="muted">No logs yet. Import your .BFL / .BBL files from the SD card.</td></tr>';
  return `<h2>Logs</h2>
    <p class="muted">Blackbox logs live here. Charts and plain-words analysis (Ideal vs Recorded, step response) arrive in phase 4.</p>
    ${importReport()}
    <div class="card"><h3>Imported logs</h3><table class="list">${rows}</table><p><button id="import-btn">Import logs or backups…</button></p></div>`;
}

function wireLibrary() {
  document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.dataset.go!;
      render();
    }),
  );
  document.getElementById('open-backups')?.addEventListener('click', () => window.omni.openBackups());
  document.getElementById('import-btn')?.addEventListener('click', async () => {
    lastImport = await window.omni.importFiles();
    render();
  });
  document.getElementById('cmp-go')?.addEventListener('click', async () => {
    compareSel = { older: ($('cmp-older') as HTMLSelectElement).value, newer: ($('cmp-newer') as HTMLSelectElement).value };
    compareResult = await window.omni.compare(compareSel.older!, compareSel.newer!);
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) =>
    b.addEventListener('click', async () => {
      viewing = { name: b.dataset.view!, text: await window.omni.readBackup(b.dataset.view!) };
      render();
    }),
  );
  document.getElementById('view-close')?.addEventListener('click', () => {
    viewing = undefined;
    render();
  });
  const note = document.getElementById('note-text') as HTMLInputElement | null;
  const addNote = async () => {
    if (!note?.value.trim()) return;
    await window.omni.addNote(note.value);
    render();
  };
  document.getElementById('note-add')?.addEventListener('click', addNote);
  note?.addEventListener('keydown', (e) => e.key === 'Enter' && addNote());
  document.querySelectorAll<HTMLElement>('[data-link]').forEach((b) => b.addEventListener('click', () => window.omni.openLink(b.dataset.link!)));
}

async function runCli(line: string) {
  if (!line.trim()) return;
  cliLog.push(`<b># ${esc(line)}</b>`);
  let r = await window.omni.run(line);
  if (r.policy.verdict === 'confirm') {
    if (confirm(`${r.policy.reason}\n\nGo ahead?`)) r = await window.omni.run(line, true);
    else {
      cliLog.push('<span class="confirm">Cancelled.</span>');
      return render();
    }
  }
  if (r.policy.verdict === 'deny') cliLog.push(`<span class="deny">Refused: ${esc(r.policy.reason ?? '')}</span>`);
  else if (r.output !== undefined) cliLog.push(esc(r.output || (r.state.mode === 'disconnected' ? 'FC is rebooting. Connect again.' : '')));
  state = r.state;
  render();
}

async function onConnectClick() {
  busy = true;
  render();
  try {
    if (state.mode !== 'disconnected') {
      if (state.unsaved && !confirm('You have unsaved changes. Disconnecting reboots the FC and throws them away. Continue?')) return;
      state = await window.omni.disconnect();
      lastResult = undefined;
    } else {
      const mode = $<HTMLSelectElement>('mode').value;
      if (mode === 'esc' && !confirm('ESC mode: take the props off and make sure the battery is plugged in. Continue?')) return;
      const r = await window.omni.connect(mode);
      lastResult = r.result;
      state = r.state;
      activeTab = mode === 'esc' ? 'esc' : 'setup';
    }
  } finally {
    busy = false;
    render();
  }
}

async function onModeChange() {
  const sel = $<HTMLSelectElement>('mode');
  if (state.mode === 'disconnected' || sel.value === state.mode) return;
  const to = sel.value;
  if (to === 'esc' && !confirm('Switching to ESC mode reboots the FC. Props off and battery in. Continue?')) {
    sel.value = state.mode;
    return;
  }
  let discard = false;
  if (state.unsaved) {
    discard = confirm('You have unsaved changes. Switching reboots the FC and throws them away. Continue?');
    if (!discard) {
      sel.value = state.mode;
      return;
    }
  }
  busy = true;
  render();
  try {
    const r = await window.omni.switchMode(to, discard);
    lastResult = r.result;
    state = r.state;
    activeTab = to === 'esc' ? 'esc' : 'setup';
  } finally {
    busy = false;
    render();
  }
}

async function init() {
  $('connect-btn').addEventListener('click', onConnectClick);
  $('mode').addEventListener('change', onModeChange);
  window.omni.onUpdateAvailable((info) => {
    $('update-text').textContent = `Update ${info.version} available`;
    $('update-banner').hidden = false;
  });
  $('update-btn').addEventListener('click', async () => {
    const r = await window.omni.installUpdate();
    if (!r.ok) alert(r.message);
  });
  state = await window.omni.state();
  render();
}

init();
