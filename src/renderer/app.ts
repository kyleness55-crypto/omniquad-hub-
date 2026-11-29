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

interface Window {
    omni: {
      state(): Promise<AppState>;
      connect(mode: string): Promise<{ result: ConnectResult; state: AppState }>;
      switchMode(mode: string, discardUnsaved?: boolean): Promise<{ result: ConnectResult; state: AppState }>;
      disconnect(): Promise<AppState>;
      run(line: string, confirmed?: boolean): Promise<{ policy: Policy; output?: string; state: AppState }>;
      openBackups(): Promise<string>;
      installUpdate(): Promise<{ ok: boolean; message?: string }>;
      onUpdateAvailable(cb: (info: { version: string }) => void): void;
    };
}

// Same tab order as Betaflight Configurator, plus the OmniQuad extras.
const TABS: Array<{ id: string; label: string; phase?: string; isNew?: boolean } | 'sep'> = [
  { id: 'setup', label: 'Setup' },
  { id: 'ports', label: 'Ports', phase: 'a later update' },
  { id: 'configuration', label: 'Configuration', phase: 'a later update' },
  { id: 'power', label: 'Power & Battery', phase: 'a later update' },
  { id: 'failsafe', label: 'Failsafe', phase: 'a later update' },
  { id: 'pid', label: 'PID Tuning', phase: 'phase 3' },
  { id: 'receiver', label: 'Receiver', phase: 'a later update' },
  { id: 'modes', label: 'Modes', phase: 'a later update' },
  { id: 'motors', label: 'Motors', phase: 'phase 2' },
  { id: 'osd', label: 'OSD', phase: 'a later update' },
  { id: 'blackbox', label: 'Blackbox', phase: 'phase 4' },
  { id: 'cli', label: 'CLI' },
  'sep',
  { id: 'logs', label: 'Logs', phase: 'phase 4', isNew: true },
  { id: 'esc', label: 'ESC', isNew: true },
  { id: 'journal', label: 'Journal', phase: 'phase 2', isNew: true },
];

let state: AppState = { mode: 'disconnected', unsaved: false, version: '' };
let lastResult: ConnectResult | undefined;
let activeTab = 'setup';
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
