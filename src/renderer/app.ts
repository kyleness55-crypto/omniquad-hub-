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
type BoardR = 'fc' | 'esc';
interface WiringLabelR { x: number; y: number; pad: string; note: string }
interface WiringDataR { version: 1; fc: { image?: string; labels: WiringLabelR[] }; esc: { image?: string; labels: WiringLabelR[] }; done?: string[]; planned?: Array<{ kind: string; uart?: number; partId?: string }> }
interface PinoutRowR { board: BoardR; pad: string; to: string; pin?: string; tip?: string }
interface DeviceR { id: string; role: string; part?: string; side: string; planned?: boolean; wires: Array<{ from: string; to: string; kind: string; note?: string; pin?: string }>; tips: string[] }
interface CommonPartR { kind: string; label: string; blurb: string; uart: 'both' | 'tx' | 'rx' | 'none'; existing?: string; free: number[]; choices: Array<{ id: string; name: string; owned: boolean }> }
interface FcGroupR { name: string; note?: string; pads: Array<{ pad: string; pin?: string; use: string; used: boolean }> }
interface WiringView { devices: DeviceR[]; common: CommonPartR[]; setup: string[][]; diagram: string; fcDiagram: string; fcGroups: FcGroupR[]; wiring: WiringDataR; images: { fc?: string; esc?: string }; pinout: PinoutRowR[]; source: string; pads: { fc: string[]; esc: string[] } }
interface SavedQuadR { slug: string; name: string; savedAt: string; board: string; hasSnapshot: boolean; hasWiring: boolean }
interface AppState { mode: 'betaflight' | 'esc' | 'disconnected'; port?: string; unsaved: boolean; identity?: Identity; version: string; practice?: { source: string; complete: boolean; switches: number[]; quad?: string } }
interface Policy { verdict: 'allow' | 'confirm' | 'deny'; reason?: string }
type ConnectResult = { ok: boolean; mode?: string; reason?: string; message?: string; escCount?: number; battery?: { cellCount: number; voltage: number }; backupPath?: string; identity?: Identity };

interface BackupInfo { name: string; at: string; size: number; automatic: boolean }
interface Change { scope: string; key: string; kind: 'changed' | 'added' | 'removed'; from?: string; to?: string; text: string }
interface JournalEntry { at: string; kind: string; text: string; file?: string }
interface BuyLink { store: string; url: string; priceUsd?: [number, number]; checked?: string; note?: string }
interface Part { id: string; category: string; brand: string; model: string; owned?: boolean; mine?: boolean; weightG?: number; specs: Record<string, unknown>; links?: BuyLink[]; notes?: string; source: string; verified: boolean }
interface FitItem { level: 'ok' | 'no' | 'check'; message: string }
interface Totals { knownWeightG: number; missingWeight: string[]; allUpWeightG?: number; maxThrustG?: number; thrustToWeight?: number }
interface Shape3 { kind: 'box' | 'cyl' | 'disc'; size: number[]; pos: [number, number, number]; rot?: [number, number, number]; color: string; opacity?: number; partId?: string; label: string }
interface Stat3 { label: string; value: string; how: string; estimate: boolean; level?: 'ok' | 'check' | 'no' }
interface BuildView { model: { stats: Stat3[]; shapes: Shape3[]; notes: string[]; totals: Totals; fits: FitItem[]; estimate?: { allUpWeightG: number; thrustToWeight?: number; guessed: string[] }; spanMm: number }; chosen: string[]; slots: string[]; parts: Part[] }
interface PresetEntry { fullPath: string; title: string; firmware_version: string[]; category: string; status: string; keywords: string[]; author: string; priority?: number }
interface PresetData { title: string; category?: string; author?: string; status?: string; firmware: string[]; description: string[]; warnings: string[]; includes: string[]; options: Array<{ group?: string; name: string; checked: boolean }> }
interface LoadedPreset { preset: PresetData; path: string; chosen: number[] }
interface QuadProfileR { version: 1; name: string; board: string; protectedSettings: string[]; protectedAux: Array<{ channel: number; label: string }>; pidProfiles: Record<string, string>; mainPidProfile: number; lockMotorDirection: boolean; parts: string[]; pilotNotes: string }
interface CatalogStatusR { mode: 'startup' | 'daily' | 'off'; lastCheck?: string; lastResult?: string; version: number; updated: string; from: 'bundled' | 'downloaded'; count: number; checking: boolean }
interface PartFieldR { key: string; label: string; unit?: string; type: 'number' | 'text' | 'list' | 'bool'; hint?: string }
interface PartFormR { category: string; brand: string; model: string; weightG?: string; specs: Record<string, string>; extra?: Record<string, string>; link?: string; priceUsd?: string; notes?: string; source?: string }
interface PartsView { lib: { updated: string; parts: Part[] }; totals: Totals; fits: Record<string, FitItem[]> }
interface HomeView { lastBackup?: BackupInfo; backupCount: number; logCount: number; recent: JournalEntry[]; totals: Totals; attention: Array<{ level: string; text: string }> }
interface TuneMeta { min?: number; max?: number; options?: string[]; locked: boolean; scope?: string }
interface TuneSection { id: string; title: string; tab: 'pid' | 'rates' | 'filters'; fields: Array<{ name: string; label: string; help?: string }>; note?: string }
interface TuneLayout { columns: Array<{ key: string; label: string }>; table: string[][]; sections: TuneSection[]; meta: Record<string, TuneMeta> }
interface SettingMeta { value?: string; options?: string[]; min?: number; max?: number; string?: { min: number; max: number }; array?: number; locked: boolean; scope?: string }
interface TabSpec { id: string; title: string; intro?: string; sections: Array<{ title: string; note?: string; fields: Array<{ name: string; label: string; help?: string }> }> }
interface PortCfg { id: number; name: string; mask: number; mspBaud: number; gpsBaud: number; telemetryBaud: number; blackboxBaud: number }
interface AuxRange { slot: number; modeId: number; channel: number; start: number; end: number; logic: number; linkedTo: number }
interface OsdItem { name: string; raw: number; x: number; y: number; visible: boolean }
interface CfgLayout { tabs: TabSpec[]; featureLabels: Record<string, string>; modeNames: Record<string, string>; portGroups: Record<string, { label: string; options: Record<string, number> }>; bauds: number[]; adjFunctions: string[]; ledFunctions: Array<{ code: string; label: string }>; ledOverlays: Array<{ code: string; label: string }>; osdWarnings: string[]; osdStats: string[]; timerSources: string[]; timerPrecisions: string[]; beeperLabels: Record<string, string> }
interface VtxTableT { bands: Array<{ number: number; name: string; letter: string; factory: boolean; freqs: number[] }>; channels: number; powerValues: number[]; powerLabels: string[] }
interface AdjRangeT { index: number; rangeChannel: number; start: number; end: number; fn: number; adjustChannel: number; center: number; scale: number }
interface LedT { index: number; x: number; y: number; dirs: string; fn: string; overlays: string; color: number }
type VtxRangeT = { index: number; auxChannel: number; band: number; channel: number; power: number; start: number; end: number };
type BeepT = { name: string; label: string; on: boolean };
type ResT = { fn: string; index: number; pin: string };
interface CfgExtra { vtxTable: VtxTableT; vtxRanges: VtxRangeT[]; beepers: BeepT[]; beacons: BeepT[]; resources: ResT[]; adj: AdjRangeT[]; leds: LedT[]; colors: Array<{ index: number; h: number; s: number; v: number }> }
interface LiveSampleT { channels: number[]; activeModes: number[]; imu?: { acc: number[]; gyro: number[]; mag: number[] }; attitude?: { roll: number; pitch: number; yaw: number }; altitude?: { altitudeM: number; varioCms: number }; gps?: { fix: boolean; sats: number; lat: number; lon: number; altM: number; speedMs: number; courseDeg: number }; motors?: number[]; telemetry?: Array<{ rpm: number; invalidPct: number; tempC: number }>; battery?: { voltage: number; cellCount: number } }
interface CfgData { values: Record<string, string>; features: { enabled: string[]; available: string[] }; activeProfile: number; ports: PortCfg[]; aux: AuxRange[]; map?: string; osd: OsdItem[]; extra?: CfgExtra; status?: Identity['status'] }
type ApplyResult = { applied: string[]; errors: string[]; state: AppState };
interface ImportResult { file: string; kind: string; savedAs?: string }

interface FwCheck { level: 'stop' | 'warn'; text: string }
interface FwLoaded { name: string; bytes: number; checks: FwCheck[] }
interface FwStatus { connected: boolean; board?: string; target?: string; firmware?: string; unsaved: boolean; fcOptions?: string[]; dfu: boolean; firmwareLoaded?: { source: string; name: string; target?: string; release?: string; bytes: number }; lastBackup?: { path: string; at: string }; busy: boolean; practice: boolean }
interface ClaudeSpend { month: string; usd: number; capUsd: number }
interface ClaudeStatus { enabled: boolean; hasKey: boolean; canEncrypt: boolean; spend: ClaudeSpend; busy: boolean; turns: number; model: string }
interface ClaudePart { id: string; category: string; brand: string; model: string; weightG?: number; specs: Record<string, unknown>; links?: Array<{ store: string; url: string; priceUsd?: [number, number] }>; notes?: string; source: string }
interface ClaudeAnswer { text: string; cli: string[][]; proposals: Array<{ id: string; part: ClaudePart }>; costUsd: number; spend: ClaudeSpend; note?: string }
interface Window {
    omni: {
      state(): Promise<AppState>;
      connect(mode: string, viaBluetooth?: boolean): Promise<{ result: ConnectResult; state: AppState }>;
      bleDevices(): Promise<Array<{ name: string; service: string; write: string; notify: string }>>;
      bleData(bytes: number[]): void;
      bleAck(id: number, err?: string): void;
      bleDropped(): void;
      bleUp(up: boolean): void;
      onBleWrite(cb: (id: number, bytes: number[]) => void): void;
      onBleClose(cb: () => void): void;
      switchMode(mode: string, discardUnsaved?: boolean): Promise<{ result: ConnectResult; state: AppState }>;
      disconnect(): Promise<AppState>;
      practiceStart(quad?: string): Promise<{ ok: boolean; message?: string; result?: ConnectResult; state?: AppState }>;
      wiringGet(): Promise<WiringView>;
      wiringSave(w: WiringDataR): Promise<WiringDataR>;
      wiringLiveCheck(): Promise<{ checks: Record<string, { state: 'ok' | 'bad' | 'look'; text: string }>; at: string }>;
      wiringImage(board: BoardR, dataUrl: string | null): Promise<boolean>;
      wiringImageFromUrl(board: BoardR, url: string): Promise<boolean>;
      quadsList(): Promise<SavedQuadR[]>;
      quadsSave(name: string): Promise<{ slug: string; list: SavedQuadR[] }>;
      quadsLoad(slug: string): Promise<{ profile: QuadProfileR; list: SavedQuadR[]; keptAs: string }>;
      quadsDelete(slug: string): Promise<SavedQuadR[]>;
      practiceStop(): Promise<AppState>;
      practiceSwitches(aux: number[]): Promise<number[]>;
      run(line: string, confirmed?: boolean): Promise<{ policy: Policy; output?: string; state: AppState }>;
      openBackups(): Promise<string>;
      tuneLayout(): Promise<TuneLayout>;
      tuneRead(): Promise<{ values: Record<string, string>; activeProfile: number }>;
      tuneApply(current: Record<string, string>, edited: Record<string, string>): Promise<{ applied: string[]; errors: string[]; state: AppState }>;
      cfgLayout(): Promise<CfgLayout>;
      cfgRead(fresh?: boolean): Promise<CfgData>;
      cfgMeta(names: string[]): Promise<Record<string, SettingMeta>>;
      applySettings(edits: Record<string, string>): Promise<ApplyResult>;
      applyPorts(ports: PortCfg[]): Promise<ApplyResult>;
      applyModes(aux: AuxRange[]): Promise<ApplyResult>;
      applyFeatures(changes: Record<string, boolean>): Promise<ApplyResult>;
      applyMap(map: string): Promise<ApplyResult>;
      applyOsd(items: Array<{ name: string; x: number; y: number; visible: boolean }>): Promise<ApplyResult>;
      sdInfo(): Promise<string>;
      readEscs(): Promise<EscReadResult>;
      escFwReleases(): Promise<Array<{ tag: string; name: string; date: string }>>;
      escBackups(): Promise<Array<{ name: string; at: string; escs: number }>>;
      escRestorePlan(name: string, keepDirection?: boolean): Promise<{ changes: string[]; errors: string[] }>;
      escRestore(name: string, keepDirection?: boolean): Promise<{ ok: boolean; errors: string[]; message?: string; backup?: string; escs?: EscInfoRow[]; mismatches?: string[] }>;
      restoreBackup(name: string): Promise<{ ok: boolean; applied: number; skipped: string[]; errors: string[]; kept: string[]; message?: string; state: AppState }>;
      escFwDownload(tag: string, pwm: number): Promise<{ name: string; source: string } | undefined>;
      escFwLoadFile(): Promise<{ name: string; source: string } | undefined>;
      escFwFlash(indexes: number[]): Promise<{ ok: boolean; results: Array<{ index: number; ok: boolean; error?: string; carried?: string[]; reset?: string[] }>; backup: string; escs: EscInfoRow[]; mismatches: string[] }>;
      onEscFwProgress(cb: (p: { esc: number; percent: number; text: string }) => void): void;
      analyzeLog(name: string): Promise<LogReport[]>;
      compareLogs(names: string[]): Promise<FlightCompareR>;
      logViewer(name: string, part: number): Promise<ViewerR>;
      wizardDefaults(): Promise<WizardIn>;
      feelGoals(): Promise<Array<{ id: string; label: string; hint: string }>>;
      feelNudge(goal: string, current: Record<string, string>): Promise<{ suggestions: Array<{ name: string; value: string; why: string }>; notes: string[]; errors: string[] }>;
      wizardSuggest(input: WizardIn): Promise<Array<{ name: string; value: string; why: string }>>;
      planEsc(edits: EscEdit[]): Promise<{ changes: string[]; errors: string[] }>;
      writeEsc(edits: EscEdit[]): Promise<{ ok: boolean; errors: string[]; message?: string; backup?: string; escs?: EscInfoRow[]; mismatches?: string[] }>;
      checkMelody(rtttl: string): Promise<{ ok: boolean; used: number; noteCount: number; errors: string[] }>;
      melodyPresets(): Promise<{ presets: Array<{ name: string; tracks: string[]; from: 'esc-configurator' | 'omniquad'; problem?: string }>; note: string }>;
      liveStart(): Promise<{ ok: boolean; message?: string; state: AppState }>;
      liveSample(parts?: string[]): Promise<LiveSampleT>;
      calibrateAcc(): Promise<boolean>;
      motorApplyOrder(seen: number[]): Promise<ApplyResult & { same?: boolean; backup?: string; value?: string }>;
      motorStart(propsOff: boolean, limitPct?: number): Promise<{ ok: boolean; problems: string[]; battery: { voltage: number; cellCount: number }; max?: number }>;
      motorSet(values: number[]): Promise<boolean>;
      motorStop(): Promise<void>;
      applyAdjustments(a: AdjRangeT[]): Promise<ApplyResult>;
      applyBeeper(c: { beeper?: Record<string, boolean>; beacon?: Record<string, boolean> }): Promise<ApplyResult>;
      applyResources(r: ResT[]): Promise<ApplyResult & { backup?: string }>;
      applyVtx(r: VtxRangeT[], power?: { values: number[]; labels: string[] }): Promise<ApplyResult>;
      applyLeds(l: LedT[]): Promise<ApplyResult>;
      vtxInfo(): Promise<string>;
      liveStop(): Promise<void>;
      backups(): Promise<BackupInfo[]>;
      readBackup(name: string): Promise<string>;
      compare(older: string, newer: string): Promise<{ changes: Change[]; cli: string }>;
      logs(): Promise<Array<{ name: string; size: number; at: string }>>;
      journal(): Promise<JournalEntry[]>;
      addNote(text: string): Promise<void>;
      importFiles(): Promise<ImportResult[]>;
      parts(): Promise<PartsView>;
      profileGet(): Promise<{ profile: QuadProfileR; suggested: Array<{ name: string; why: string }>; board?: string }>;
      profileSave(p: QuadProfileR): Promise<QuadProfileR>;
      catalogStatus(): Promise<CatalogStatusR>;
      catalogCheck(): Promise<{ ok: boolean; message: string; downloaded: number; status: CatalogStatusR }>;
      catalogSetMode(mode: string): Promise<CatalogStatusR>;
      onCatalogUpdated(cb: () => void): void;
      partFields(): Promise<{ fields: Record<string, PartFieldR[]>; labels: Record<string, string> }>;
      partCheckForm(form: PartFormR): Promise<{ part?: Part; errors: string[] }>;
      partSaveForm(form: PartFormR, replaceId?: string, onQuad?: boolean): Promise<{ part?: Part; errors: string[] }>;
      partForm(id: string): Promise<PartFormR | undefined>;
      partRemove(id: string): Promise<void>;
      partSetOnQuad(id: string, on: boolean): Promise<void>;
      partShare(id: string): Promise<void>;
      partExtract(input: { url?: string; text?: string }): Promise<{ form?: PartFormR; message: string; costUsd: number }>;
      bugReport(description: string): Promise<{ file: string; errors: number }>;
      presetIndex(): Promise<{ presets: PresetEntry[]; cached: boolean; offline?: boolean }>;
      presetLoad(fullPath: string): Promise<LoadedPreset>;
      presetLoadMine(name: string): Promise<LoadedPreset>;
      presetPreview(chosen: number[]): Promise<{ lines: string[]; checks: Array<{ line: string; ok: boolean; needsConfirm: boolean; reason?: string }> }>;
      presetApply(title: string, lines: string[], allowWiring?: boolean): Promise<{ applied: string[]; skipped: Array<{ line: string; reason: string }>; errors: string[]; state: AppState }>;
      presetsMine(): Promise<Array<{ name: string; preset: PresetData }>>;
      presetSaveMine(title: string, description: string, lines: string[]): Promise<{ name: string }>;
      buildModel(ids?: string[]): Promise<BuildView>;
      openLink(url: string): Promise<void>;
      home(): Promise<HomeView>;
      installUpdate(): Promise<{ ok: boolean; message?: string }>;
      onUpdateAvailable(cb: (info: { version: string }) => void): void;
      onUpdateProgress(cb: (p: { percent: number; transferred: number; total: number }) => void): void;
      onUpdateError(cb: (msg: string) => void): void;
      claudeStatus(): Promise<ClaudeStatus>;
      claudeSetEnabled(on: boolean): Promise<ClaudeStatus>;
      claudeSetKey(key: string): Promise<ClaudeStatus>;
      claudeClearKey(): Promise<ClaudeStatus>;
      claudeSetCap(usd: number): Promise<ClaudeStatus>;
      claudeReset(): Promise<void>;
      claudeStop(): Promise<void>;
      claudeAsk(input: { question: string; tab: string; screen: string }): Promise<ClaudeAnswer>;
      claudeAddPart(id: string): Promise<{ brand: string; model: string }>;
      onClaudeDelta(cb: (t: string) => void): void;
      fwStatus(): Promise<FwStatus>;
      fwTargets(): Promise<string[]>;
      fwReleases(target: string): Promise<Array<{ release: string; label?: string }>>;
      fwOptions(target: string, release: string): Promise<{ detail: { target: string; release: string; cloudBuild: boolean }; groups: Record<string, Array<{ name: string; value: string }>>; chosen: string[]; fromFc: boolean }>;
      fwCloudBuild(target: string, release: string, chosen: string[]): Promise<FwLoaded>;
      fwLoadFile(): Promise<FwLoaded | undefined>;
      fwChecks(): Promise<FwCheck[]>;
      fwFlash(opts: { wholeChip: boolean; acceptWarnings: boolean }): Promise<{ ok: true; backup?: string; bytes: number; state: AppState }>;
      fwStop(): Promise<void>;
      compat(): Promise<CompatData>;
      propFilter(blades?: number): Promise<PropFilterR>;
      ratesSources(): Promise<Array<{ id: string; label: string }>>;
      elrsUid(phrase: string): Promise<number[]>;
      elrsProbe(host: string): Promise<ElrsProbeR>;
      elrsPickFile(): Promise<ElrsFileR | undefined>;
      elrsClearFile(): Promise<void>;
      elrsFlash(host: string): Promise<{ status: string; message: string; device: ElrsDeviceR }>;
      vtxPlan(bands: Array<{ letter: string; number?: number; freqs: number[] }> | undefined, opt: { pilots: number; taken?: number[]; preferIsm?: boolean; mine?: number }): Promise<VtxPlanR>;
      ratesInfo(current: Record<string, string>, compareId?: string): Promise<RatesInfoR>;
      radioState(): Promise<RadioStateR>;
      radioConnect(pickFolder: boolean): Promise<{ ok: boolean; message?: string; state: RadioStateR }>;
      radioDisconnect(): Promise<RadioStateR>;
      radioModel(file: string, links: RadioLinks): Promise<{ text: string; view: ModelViewR }>;
      radioFcLinks(): Promise<RadioLinks>;
      radioPreview(file: string, edits: RadioEdit[], links: RadioLinks, unlockSticks?: boolean): Promise<RadioPreviewR>;
      radioWrite(file: string, edits: RadioEdit[], expected: string, unlockSticks?: boolean): Promise<{ backup: string; text: string }>;
      radioBackups(): Promise<string[]>;
      radioRestore(file: string, backup: string): Promise<{ before: string }>;
      radioOpenBackups(): Promise<void>;
      radioOpenElrs(): Promise<void>;
      fwRestore(): Promise<{ applied: number; skipped: string[]; errors: string[]; state: AppState }>;
      onFwProgress(cb: (p: { stage: string; percent: number; text: string }) => void): void;
    };
}

// Same tab order as Betaflight Configurator, plus the OmniQuad extras.
type TabDef = { id: string; label: string; phase?: string };
/** Sidebar menu: Home on its own, then framed groups, each with its own colour. */
const MENU: Array<{ id: string; label: string; color: string; tabs: TabDef[] }> = [
  { id: 'fc', label: 'Flight controller', color: '#ffb81c', tabs: [
    { id: 'setup', label: 'Setup' }, { id: 'firmware', label: 'Firmware Flasher' }, { id: 'ports', label: 'Ports' }, { id: 'configuration', label: 'Configuration' }, { id: 'power', label: 'Power & Battery' },
    { id: 'failsafe', label: 'Failsafe' }, { id: 'receiver', label: 'Receiver' }, { id: 'modes', label: 'Modes' }, { id: 'adjustments', label: 'Adjustments' },
    { id: 'motors', label: 'Motors' }, { id: 'osd', label: 'OSD' }, { id: 'vtx', label: 'Video Transmitter' }, { id: 'ledstrip', label: 'LED Strip' },
    { id: 'gps', label: 'GPS' }, { id: 'sensors', label: 'Sensors' }, { id: 'blackbox', label: 'Blackbox' }, { id: 'cli', label: 'CLI' },
  ] },
  { id: 'tune', label: 'Tuning & logs', color: '#58a6ff', tabs: [{ id: 'pid', label: 'PID Tuning' }, { id: 'presets', label: 'Presets' }, { id: 'logs', label: 'Logs' }] },
  { id: 'hw', label: 'ESC & radio', color: '#3fb950', tabs: [{ id: 'esc', label: 'ESC' }, { id: 'radio', label: 'Radio' }, { id: 'elrs', label: 'ExpressLRS' }] },
  { id: 'lib', label: 'Library', color: '#c084fc', tabs: [{ id: 'build', label: 'Build & Parts' }, { id: 'build3d', label: '3D Build' }, { id: 'wiring', label: 'Wiring' }, { id: 'backups', label: 'Backups' }, { id: 'journal', label: 'Journal' }] },
];
const TABS: Array<TabDef | 'sep'> = [{ id: 'home', label: 'Home' }, ...MENU.flatMap((g) => g.tabs)];

/** Simple line icons (24x24 paths) for the menu. */
const ICONS: Record<string, string> = {
  home: 'M3 11l9-7 9 7v9H3z', setup: 'M7 5h10v14H7zM10 1v4M14 1v4M10 19v4M14 19v4', ports: 'M4 8h16v8H4zM8 8v8M12 8v8M16 8v8',
  configuration: 'M4 7h16M4 12h16M4 17h10', power: 'M3 8h15v8H3zM21 11v2', failsafe: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  receiver: 'M5 12a7 7 0 0114 0M8 12a4 4 0 018 0M12 12v8', modes: 'M4 9h16v6H4zM15 12h.01', adjustments: 'M5 4v16M12 4v16M19 4v16M3 9h4M10 15h4M17 7h4',
  motors: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 12l4-3', osd: 'M3 5h18v12H3zM7 21h10M7 9h4M7 13h7', vtx: 'M12 13v8M8 21h8M8 9a4 4 0 018 0M5 7a7 7 0 0114 0',
  ledstrip: 'M4 12h16M6 9v6M10 9v6M14 9v6M18 9v6', gps: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 8v4', sensors: 'M3 12h4l3-7 4 14 3-7h4',
  blackbox: 'M4 6h16v12H4zM4 10h16M8 14h3', cli: 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5', pid: 'M4 6h10M4 12h6M4 18h12M17 4v4M13 10v4M19 16v4',
  presets: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h4', logs: 'M3 17l5-6 4 4 8-9', esc: 'M13 3L5 14h6l-1 7 8-11h-6z', radio: 'M5 9h14v11H5zM9 9V3M9 14h.01M15 14h.01',
  firmware: 'M12 3v12M7 10l5 5 5-5M4 20h16', build: 'M4 4h16v16H4zM4 9h16M9 9v11', build3d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5', wiring: 'M5 5h6v6H5zM13 13h6v6h-6zM11 8h4a2 2 0 012 2v3M8 11v4a2 2 0 002 2h3',
  elrs: 'M4 18l4-4M8 10a6 6 0 018 0M5 7a10 10 0 0114 0M12 14h.01M16 18h4',
  backups: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2', journal: 'M6 3h11a1 1 0 011 1v16a1 1 0 01-1 1H6zM9 7h6M9 11h6',
};
const icon = (id: string) => `<svg class="mi" viewBox="0 0 24 24"><path d="${ICONS[id] ?? 'M5 12h14'}"/></svg>`;
const chevron = '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';

/** Small per-PC preferences (menu groups left closed, theme). Never needed for anything to work. */
function pref<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(`omni.${key}`);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function setPref(key: string, v: unknown) {
  try {
    localStorage.setItem(`omni.${key}`, JSON.stringify(v));
  } catch {
    /* fine: only a convenience */
  }
}
const THEMES = [['dark', 'Dark'], ['light', 'Light'], ['contrast', 'High contrast']] as const;
function applyTheme(t: string = pref('theme', 'dark')) {
  document.body.dataset.theme = THEMES.some(([id]) => id === t) ? t : 'dark';
}

let state: AppState = { mode: 'disconnected', unsaved: false, version: '' };
/** The My quad profile: personal locks and labels. Empty for a new user, so nothing is locked. */
let myQuad: QuadProfileR | undefined;
const lockedAux = (ch: number) => !!myQuad?.protectedAux.some((a) => a.channel === ch);
const lockedAuxText = () => (myQuad?.protectedAux ?? []).map((a) => `AUX${a.channel + 1} (${a.label})`).join(', ');
const pidLabel = (n: number): string | undefined => myQuad?.pidProfiles[String(n)];
const mainProfile = () => myQuad?.mainPidProfile ?? 0;
const hasProfileLabels = () => !!myQuad && Object.keys(myQuad.pidProfiles).length > 0;
let lastResult: ConnectResult | undefined;
let activeTab = 'home';
let busy = false;
const cliLog: string[] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function renderTabs() {
  const nav = $('tabs');
  const closed = new Set(pref<string[]>('menuClosed', []));
  const item = (t: TabDef) => `<button class="mitem${t.id === activeTab ? ' active' : ''}" data-tab="${t.id}"><span class="mic">${icon(t.id)}</span><span class="ml">${esc(t.label)}</span>${chevron}</button>`;
  nav.innerHTML =
    `<div class="mhome">${item({ id: 'home', label: 'Home' })}</div>` +
    MENU.map((g) => {
      const hasActive = g.tabs.some((t) => t.id === activeTab);
      const open = hasActive || !closed.has(g.id);
      return `<div class="mgroup${open ? ' open' : ''}" style="--gc:${g.color}"><button class="mhead" data-group="${g.id}" ${hasActive ? 'title="Holds the tab you are on"' : ''}>${chevron}<span class="gdot"></span><span class="gl">${esc(g.label)}</span><span class="cnt">${g.tabs.length}</span></button>
        <div class="mitems">${g.tabs.map(item).join('')}</div></div>`;
    }).join('');
  nav.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => (b.onclick = () => {
    activeTab = b.dataset.tab!;
    render();
  }));
  nav.querySelectorAll<HTMLElement>('[data-group]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.group!;
    const now = new Set(pref<string[]>('menuClosed', []));
    if (now.has(id)) now.delete(id);
    else now.add(id);
    setPref('menuClosed', [...now]);
    renderTabs();
  }));
}

/** Active PID profile: the newest reading from PID Tuning or Configuration, else the one seen at connect. */
let profileSeen: number | undefined;
function profileNow(): number | undefined {
  return profileSeen ?? state.identity?.profile;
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
  const chip = $('profile-chip');
  const prof = state.mode === 'betaflight' ? profileNow() : undefined;
  chip.hidden = prof === undefined;
  if (prof !== undefined) {
    const main = mainProfile();
    const lbl = pidLabel(prof);
    const good = !hasProfileLabels() || prof === main;
    chip.textContent = `PID profile ${prof}${lbl ? ` (${lbl})` : ''}${good ? '' : `, not your main profile ${main}`}`;
    chip.className = 'profile-chip' + (!hasProfileLabels() ? '' : good ? ' good' : ' bad');
    chip.title = good ? 'The PID profile the FC is using now.' : `The FC picks the profile from the battery when it powers up (auto_profile_cell_count). Unplug everything, plug the battery in first, then USB.`;
  }
  const sel = $<HTMLSelectElement>('mode');
  if (on && !state.practice) sel.value = state.mode === 'betaflight' && state.port === 'bluetooth' ? 'betaflight-ble' : state.mode;
  if (state.practice) {
    st.textContent = `Practice: ${state.mode === 'esc' ? 'ESC mode' : 'Betaflight'}`;
    st.className = 'status practice';
    btn.textContent = busy ? 'Working…' : 'Stop practice';
  }
  const rchip = $('radio-chip');
  rchip.hidden = !radioUi.st.connected;
  if (radioUi.st.connected) rchip.textContent = `Radio: ${radioUi.st.radio?.boardName ?? 'EdgeTX'}`;
  if (!on && sel.value === 'radio') {
    btn.textContent = busy || radioUi.busy ? 'Working…' : radioUi.st.connected ? 'Disconnect radio' : 'Connect';
    btn.className = 'connect-btn' + (radioUi.st.connected ? ' on' : '');
    st.textContent = radioUi.st.connected ? 'Radio connected (SD card)' : 'Radio not connected';
    st.className = 'status' + (radioUi.st.connected ? ' on' : '');
  }
  renderPracticeBanner();
}

const SW_POS: Array<[number, string]> = [[1000, 'low'], [1500, 'mid'], [2000, 'high']];
/** App version next to the name in the top bar. */
function showVersion() {
  const brand = document.querySelector('.topbar .brand');
  if (!brand || !state.version || brand.querySelector('.ver')) return;
  const v = document.createElement('small');
  v.className = 'ver';
  v.textContent = `v${state.version}`;
  v.title = `OmniQuad Hub version ${state.version}`;
  brand.appendChild(v);
}

function renderPracticeBanner() {
  const b = $('practice-banner');
  const p = state.practice;
  b.hidden = !p;
  if (!p) return;
  const sw = p.switches
    .map((v, i) => `<span class="sw">AUX${i + 1} ${SW_POS.map(([val, l]) => `<button class="small${Math.abs(v - val) < 250 ? ' primary' : ''}" data-sw="${i}" data-val="${val}">${l}</button>`).join('')}</span>`)
    .join('');
  const small = pref<boolean>('practiceBannerSmall', false);
  const toggle = `<button class="small pb-toggle" data-pb-toggle title="${small ? 'Show the full practice box' : 'Shrink this box to one line'}">${small ? 'Show ▾' : 'Shrink ▴'}</button>`;
  b.classList.toggle('collapsed', small);
  if (small) {
    const pos = (v: number) => SW_POS.find(([val]) => Math.abs(v - val) < 250)?.[1] ?? String(v);
    b.innerHTML = `<div class="pb-line"><span><b>PRACTICE MODE</b> · no real quad · ${p.switches.map((v, i) => `AUX${i + 1} ${pos(v)}`).join(', ')}</span>${toggle}</div>`;
  } else {
    b.innerHTML = `<div class="pb-line"><div><b>PRACTICE MODE.</b> A pretend quad made from ${esc(p.source)}. Nothing here reaches your real quad; "Save" only saves inside practice.
    ${p.complete ? '' : '<br><span class="small-text">Some settings are Betaflight defaults or placeholders, because only a backup was available. Connect your real quad once and open the Configuration and PID Tuning tabs, and practice will copy every setting.</span>'}</div>
    ${toggle}</div>
    <div class="row small-text">Pretend switches: ${sw}</div>`;
  }
  b.querySelector<HTMLButtonElement>('[data-pb-toggle]')?.addEventListener('click', () => {
    setPref('practiceBannerSmall', !small);
    renderPracticeBanner();
  });
  b.querySelectorAll<HTMLButtonElement>('[data-sw]').forEach((x) =>
    x.addEventListener('click', async () => {
      const cur = [...(state.practice?.switches ?? [1000, 1000, 1000, 1000])];
      cur[Number(x.dataset.sw)] = Number(x.dataset.val);
      const now = await window.omni.practiceSwitches(cur);
      if (state.practice) state.practice.switches = now;
      renderPracticeBanner();
    }),
  );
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
      <tr><td>Active profile</td><td>${id.profile ?? '?'}${id.profile !== undefined && pidLabel(id.profile) ? ` (${esc(pidLabel(id.profile)!)})` : ''}</td></tr>
      <tr><td>CPU load</td><td>${s.cpuLoadPercent ?? '?'}%</td></tr>
      <tr><td>Arming blocked by</td><td>${esc(s.armingDisableFlags.join(', ') || 'nothing')}</td></tr>
      <tr><td>Access</td><td>${id.readOnly ? 'Read only' : 'Read and write (with your confirm for save)'}</td></tr>
    </table></div>
    ${attitudeCard()}
    <div class="card"><h3>Backup</h3>
      <p>${lastResult?.backupPath ? `Saved your <code>diff all</code> to ${esc(lastResult.backupPath)}` : state.practice ? 'Practice mode never writes backups. Your real backups are untouched.' : 'A backup is saved every time you connect.'}</p>
      <button id="open-backups">Open backups folder</button></div>`;
}

interface EscSettingRow { name: string; label: string; group: string; individual: boolean; type: 'enum' | 'bool' | 'number'; raw: number; shown: number; text: string; editable: boolean; lockReason?: string; options?: Array<{ value: number; label: string }>; min?: number; max?: number; step?: number; hidden?: boolean }
interface EscInfoRow { index: number; firmware: string; version?: string; layout: string; mcu: string; layoutRevision: number; known: boolean; settings: EscSettingRow[]; melody?: { bytes: number[]; rtttl: string; waitMs: number } }
interface EscReadResult { escs: Array<{ index: number; info?: EscInfoRow; error?: string }>; mismatches: string[] }
interface EscEdit { index: number; settings: Record<string, number>; song?: string }
let escRead: EscReadResult | undefined;
let escReading = false;
let escWriting = false;
let escMsg: { kind: 'ok' | 'warn' | 'stop'; text: string } | undefined;
/** Common edits (all ESCs) and per-ESC edits, in Configurator's shown units. */
let escCommon: Record<string, number> = {};
let escInd: Record<number, Record<string, number>> = {};

function escControl(s: EscSettingRow, value: number, attrs: string): string {
  const dis = s.editable && !escWriting ? '' : 'disabled';
  if (s.type === 'number') return `<input type="number" class="num esc-in" ${attrs} min="${s.min ?? 0}" max="${s.max ?? 255}" step="${s.step ?? 1}" value="${value}" ${dis}>`;
  const opts = s.options ?? [];
  const known = opts.some((o) => o.value === value);
  return `<select class="esc-in" ${attrs} ${dis}>${known ? '' : `<option value="${value}" selected>Unknown (${value})</option>`}${opts.map((o) => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
}

function escInfos(): EscInfoRow[] {
  return escRead?.escs.flatMap((e) => (e.info ? [e.info] : [])) ?? [];
}

function escTab(): string {
  if (!(state.mode === 'esc' && lastResult?.ok && lastResult.mode === 'esc')) {
    escRead = undefined;
    escCommon = {};
    escInd = {};
    return `<h2>ESC</h2><div class="card"><p>Pick <b>ESC</b> mode at the top and connect (props off, battery in). The FC hands control to the ESCs until it reboots, so the app handles that switch for you.</p>
    <p class="muted">Then press <b>Read settings</b>, like in ESC Configurator. Reading never changes anything on the ESCs.</p></div>`;
  }
  const infos = escInfos();
  const pending = escPendingCount();
  const head = `<h2>ESC</h2><div class="card"><p>Found <b>${lastResult.escCount}</b> ESCs. Battery at ${lastResult.battery?.voltage.toFixed(2)} V.</p>
    <div class="row"><button id="esc-read" ${escReading || escWriting ? 'disabled' : ''}>${escReading ? 'Reading…' : escRead ? 'Read settings' : 'Read settings'}</button>
    ${infos.length ? `<button id="esc-write" class="primary" ${pending && !escWriting ? '' : 'disabled'}>${escWriting ? 'Writing…' : `Write settings${pending ? ` (${pending})` : ''}`}</button>
    <button id="esc-undo" ${pending && !escWriting ? '' : 'disabled'}>Undo edits</button>` : ''}</div>
    <p class="muted small-text">Same as ESC Configurator: Read, change, then Write. Write saves a backup of all ESCs first, asks you to confirm, and reads them back to check.</p>
    ${escMsg ? `<div class="problem ${escMsg.kind === 'ok' ? 'info' : escMsg.kind}">${esc(escMsg.text)}</div>` : ''}</div>`;
  if (!escRead) return head;
  const errors = escRead.escs.filter((e) => e.error).map((e) => `<div class="problem warn">${esc(e.error!)}</div>`).join('');
  const first = infos[0];
  if (!first) return head + errors;
  const unknown = infos.filter((e) => !e.known);
  const unk = unknown.length ? `<div class="problem warn">${unknown.map((e) => `ESC ${e.index + 1}: ${esc(e.firmware)} ${esc(e.version ?? '')} (layout ${e.layoutRevision})`).join(', ')}: the app doesn't know these settings, so they're read-only.</div>` : '';
  const mism = escRead.mismatches.length
    ? `<div class="problem warn">Not the same on every ESC: ${esc(escRead.mismatches.join(', '))} (red below). Picking a value sets it on all ESCs.</div>`
    : '';
  const info = `<div class="card"><table class="esc-table"><tr><th></th>${infos.map((e) => `<th>ESC ${e.index + 1}</th>`).join('')}</tr>
    <tr><td>Firmware</td>${infos.map((e) => `<td>${esc(`${e.firmware} ${e.version ?? ''}`)}</td>`).join('')}</tr>
    <tr><td>Layout</td>${infos.map((e) => `<td>${esc(e.layout)}</td>`).join('')}</tr>
    <tr><td>Chip</td>${infos.map((e) => `<td>${esc(e.mcu)}</td>`).join('')}</tr></table></div>`;
  // Common settings, grouped like Configurator
  const common = first.settings.filter((s) => !s.individual);
  const groups = [...new Set(common.map((s) => s.group))];
  const pwmDyn = (escCommon.PWM_FREQUENCY ?? first.settings.find((s) => s.name === 'PWM_FREQUENCY')?.shown) === 0;
  const commonHtml = groups
    .map((g) => {
      const rows = common
        .filter((s) => s.group === g && (!s.hidden || pwmDyn))
        .map((s) => {
          const vals = infos.map((e) => e.settings.find((x) => x.name === s.name)?.shown);
          const differs = new Set(vals).size > 1;
          const edited = s.name in escCommon;
          const v = escCommon[s.name] ?? s.shown;
          return `<tr class="${differs && !edited ? 'differs' : ''}${edited ? ' changed' : ''}"><td>${esc(s.label)}${s.lockReason ? ` 🔒${s.name === 'MOTOR_DIRECTION' && myQuad?.lockMotorDirection ? unlockBtn('escdir:1') : ''}` : ''}</td><td>${escControl(s, v, `data-common="${s.name}"`)}</td>
            <td class="muted small-text">${differs && !edited ? esc(infos.map((e, k) => `ESC ${e.index + 1}: ${e.settings.find((x) => x.name === s.name)?.text}`).join(', ')) : ''}</td></tr>`;
        })
        .join('');
      return rows ? `<h4>${esc(g)}</h4><table class="kv tunekv">${rows}</table>` : '';
    })
    .join('');
  const ind = first.settings.filter((s) => s.individual);
  const indHtml = `<table class="esc-table"><tr><th></th>${infos.map((e) => `<th>ESC ${e.index + 1}</th>`).join('')}</tr>${ind
    .map((s) => `<tr><td>${esc(s.label)}${s.lockReason ? ' 🔒' : ''}</td>${infos
      .map((e) => {
        const es = e.settings.find((x) => x.name === s.name)!;
        const v = escInd[e.index]?.[s.name] ?? es.shown;
        return `<td${escInd[e.index] && s.name in escInd[e.index] ? ' class="changed"' : ''}>${escControl(es, v, `data-ind="${s.name}" data-esc="${e.index}"`)}</td>`;
      })
      .join('')}</tr>`)
    .join('')}</table>${ind.some((s) => s.lockReason) ? `<p class="muted small-text">${esc(ind.find((s) => s.lockReason)!.lockReason!)}</p>` : ''}`;
  const settingsCard = `<div class="card"><h3>Common settings</h3><p class="muted small-text">Applied to every ESC, like ESC Configurator.</p>${commonHtml}</div>
    <div class="card"><h3>Individual settings</h3>${indHtml}</div>`;
  const songs = songCard(infos);
  return head + errors + unk + mism + info + settingsCard + songs + escRestoreCard(infos, pending) + escFwCard(infos, pending);
}

function escOrigSong(e: EscInfoRow | undefined): string {
  return e?.melody?.rtttl && !/:\s*$/.test(e.melody.rtttl) ? e.melody.rtttl : '';
}

/** Edits per ESC, only what differs from what was read. */
function escEdits(): EscEdit[] {
  return escInfos()
    .filter((e) => e.known)
    .map((e) => {
      const settings: Record<string, number> = {};
      for (const [n, v] of Object.entries(escCommon)) if (e.settings.find((x) => x.name === n)?.shown !== v) settings[n] = v;
      for (const [n, v] of Object.entries(escInd[e.index] ?? {})) if (e.settings.find((x) => x.name === n)?.shown !== v) settings[n] = v;
      const song = escSongs[e.index];
      const edit: EscEdit = { index: e.index, settings };
      if (song !== undefined && song.trim() !== escOrigSong(e)) edit.song = song;
      return edit;
    })
    .filter((e) => Object.keys(e.settings).length || e.song !== undefined);
}

function escPendingCount(): number {
  return escEdits().reduce((n, e) => n + Object.keys(e.settings).length + (e.song !== undefined ? 1 : 0), 0);
}

let escSongs: string[] = [];
let songSame = true;
let presets: Array<{ name: string; tracks: string[]; from: 'esc-configurator' | 'omniquad'; problem?: string }> = [];
let presetNote = '';

function songCard(infos: EscInfoRow[]): string {
  if (escSongs.length !== infos.length) escSongs = infos.map((e) => (e.melody?.rtttl && !/:\s*$/.test(e.melody.rtttl) ? e.melody.rtttl : ''));
  const rows = (songSame ? [infos[0]] : infos)
    .map((e, k) => {
      const i = songSame ? 0 : k;
      const orig = e.melody?.rtttl && !/:\s*$/.test(e.melody.rtttl) ? e.melody.rtttl : '';
      return `<div class="melody-edit"><div class="row"><b>${songSame ? 'All ESCs' : `ESC ${e.index + 1}`}</b>
        <button class="small melody-play" data-i="${i}">▶ Play</button>
        ${escSongs[i] !== orig ? `<button class="small" data-songreset="${i}">Back to what's on the ESC</button>` : ''}
        <span class="muted small-text">${orig ? 'On the ESC now: ' + esc(orig) : 'No song on the ESC now (default beeps).'}</span></div>
        <textarea class="song" data-i="${i}" rows="2" spellcheck="false" placeholder="Name:b=125,o=5,d=8:c,e,g">${esc(escSongs[i])}</textarea>
        <div class="song-check muted small-text" id="songcheck-${i}"></div></div>`;
    })
    .join('');
  return `<div class="card"><h3>Startup songs</h3>
    <p class="muted">What the ESCs play when you plug the battery in. Songs use RTTTL like ESC Configurator. ▶ Play uses your PC speaker only: the motors don't move.</p>
    <div class="row"><label>Start from: <select id="song-preset"><option value="">${presets.length ? 'Pick a ready-made song…' : 'Loading songs…'}</option>${songOptions()}</select></label>
    <label><input type="checkbox" id="song-same" ${songSame ? 'checked' : ''}> Same song on all ESCs</label></div>
    ${presetNote ? `<p class="muted small-text">${esc(presetNote)}</p>` : ''}
    ${rows}
    <p class="muted small-text">Song changes are sent with <b>Write settings</b> at the top, together with any other changes.</p></div>`;
}

function songOptions(): string {
  const opt = (p: (typeof presets)[number], i: number) =>
    `<option value="${i}">${esc(p.name)}${p.tracks.length > 1 ? ` (${p.tracks.length} parts, one per ESC)` : ''}${p.problem ? ' (needs fixing)' : ''}</option>`;
  const group = (from: string, label: string) => {
    const items = presets.map((p, i) => (p.from === from ? opt(p, i) : '')).join('');
    return items ? `<optgroup label="${label}">${items}</optgroup>` : '';
  };
  return group('esc-configurator', 'Same list as ESC Configurator') + group('omniquad', 'OmniQuad Hub songs');
}

async function checkSongs() {
  for (const ta of Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea.song'))) {
    const i = Number(ta.dataset.i);
    const box = document.getElementById(`songcheck-${i}`);
    if (!box) continue;
    if (!ta.value.trim()) {
      box.textContent = 'Empty: the ESC keeps its default beeps.';
      box.className = 'song-check muted small-text';
      continue;
    }
    const r = await window.omni.checkMelody(ta.value);
    box.textContent = r.ok ? `Fits: ${r.noteCount} notes, uses ${r.used} of 124 bytes.` : r.errors.join(' ');
    box.className = `song-check small-text ${r.ok ? 'good' : 'bad'}`;
  }
}

const escErr = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---- ESC firmware (Bluejay flasher), like ESC Configurator's "Flash" ----
const escFw: {
  releases?: Array<{ tag: string; name: string; date: string }>;
  loading?: boolean;
  tag?: string;
  pwm: number;
  loaded?: { name: string; source: string };
  pick: Record<number, boolean>;
  flashing?: boolean;
  progress?: { esc: number; percent: number; text: string };
  msg?: { kind: 'ok' | 'warn' | 'stop'; text: string };
  tried?: boolean;
} = { pwm: 24, pick: {} };

function escFwCard(infos: EscInfoRow[], pending: number): string {
  if (!infos.length) return '';
  const now = infos[0];
  const rel = escFw.releases ?? [];
  const tag = escFw.tag ?? rel[0]?.tag;
  const needsPwm = !!tag && /^v0\.(\d|1\d|2[01])(\.|$)/.test(tag);
  const picked = infos.filter((e) => escFw.pick[e.index] !== false);
  const busy = escFw.flashing || escReading || escWriting;
  const prog = escFw.flashing ? (escFw.progress ? `<progress id="escfw-bar" max="100" value="${escFw.progress.percent}"></progress><div class="small-text" id="escfw-text">ESC ${escFw.progress.esc + 1}: ${esc(escFw.progress.text)}</div>` : '<div class="small-text">Starting…</div>') : '';
  return `<div class="card"><h3>ESC firmware</h3>
    <p class="muted">Like ESC Configurator's Flash. Your ESCs have <b>${esc(`${now.firmware} ${now.version ?? ''}`)}</b>, layout <b>${esc(now.layout)}</b>. You only need this to change Bluejay versions.</p>
    <div class="row"><label>Bluejay version: <select id="escfw-tag" ${busy ? 'disabled' : ''}>${rel.length ? rel.map((r) => `<option value="${esc(r.tag)}" ${r.tag === tag ? 'selected' : ''}>${esc(r.tag)}${r.date ? ` (${esc(r.date)})` : ''}</option>`).join('') : `<option>${escFw.loading ? 'Loading…' : 'Not loaded'}</option>`}</select></label>
    ${needsPwm ? `<label>PWM: <select id="escfw-pwm" ${busy ? 'disabled' : ''}>${[24, 48, 96].map((k) => `<option value="${k}" ${k === escFw.pwm ? 'selected' : ''}>${k} kHz${k === 24 ? ' (yours now)' : ''}</option>`).join('')}</select></label>` : ''}
    <button id="escfw-get" ${busy || !tag ? 'disabled' : ''}>Download</button>
    <button id="escfw-file" ${busy ? 'disabled' : ''}>Load .hex file…</button></div>
    ${escFw.loaded ? `<p>Ready: <b>${esc(escFw.loaded.name)}</b></p>` : ''}
    <div class="row">${infos.map((e) => `<label class="chk"><input type="checkbox" class="escfw-pick" data-esc="${e.index}" ${escFw.pick[e.index] !== false ? 'checked' : ''} ${busy ? 'disabled' : ''}> ESC ${e.index + 1}</label>`).join('')}</div>
    <div class="row"><button id="escfw-flash" class="danger" ${!escFw.loaded || !picked.length || busy || pending ? 'disabled' : ''}>${escFw.flashing ? 'Flashing…' : `Flash ${picked.length} ESC${picked.length === 1 ? '' : 's'}`}</button></div>
    ${pending ? `<p class="muted small-text">Write or undo your setting edits first.</p>` : ''}
    ${prog}
    ${escFw.msg ? `<div class="problem ${escFw.msg.kind === 'ok' ? 'info' : escFw.msg.kind}">${esc(escFw.msg.text)}</div>` : ''}
    <p class="muted small-text">Before writing, the app checks the file is Bluejay for your layout and chip. It saves a backup of all ESCs first, then flashes one ESC at a time and stops at the first problem. Your settings and startup song are put back afterwards. If a flash is cut off, the ESC still starts its bootloader, so you can flash it again. Props off, and keep the battery plugged in.</p></div>`;
}

function wireEscFw() {
  if (!document.getElementById('escfw-tag')) return;
  if (!escFw.releases && !escFw.loading && !escFw.tried) {
    escFw.loading = true;
    escFw.tried = true;
    window.omni.escFwReleases().then((r) => (escFw.releases = r)).catch((e) => (escFw.msg = { kind: 'warn', text: `Couldn't get the Bluejay versions from GitHub (${escErr(e)}). You can still load a .hex file.` })).finally(() => {
      escFw.loading = false;
      if (activeTab === 'esc') render();
    });
  }
  document.getElementById('escfw-tag')?.addEventListener('change', (ev) => {
    escFw.tag = (ev.target as HTMLSelectElement).value;
    escFw.loaded = undefined;
    render();
  });
  document.getElementById('escfw-pwm')?.addEventListener('change', (ev) => {
    escFw.pwm = Number((ev.target as HTMLSelectElement).value);
    escFw.loaded = undefined;
    render();
  });
  document.querySelectorAll<HTMLInputElement>('.escfw-pick').forEach((c) => c.addEventListener('change', () => {
    escFw.pick[Number(c.dataset.esc)] = c.checked;
    render();
  }));
  const load = async (f: () => Promise<{ name: string; source: string } | undefined>) => {
    escFw.msg = undefined;
    try {
      const r = await f();
      if (r) escFw.loaded = r;
    } catch (e) {
      escFw.msg = { kind: 'stop', text: escErr(e) };
    }
    render();
  };
  document.getElementById('escfw-get')?.addEventListener('click', () => load(() => window.omni.escFwDownload(escFw.tag ?? escFw.releases?.[0]?.tag ?? '', escFw.pwm)));
  document.getElementById('escfw-file')?.addEventListener('click', () => load(() => window.omni.escFwLoadFile()));
  document.getElementById('escfw-flash')?.addEventListener('click', async () => {
    const list = escInfos().filter((e) => escFw.pick[e.index] !== false).map((e) => e.index);
    if (!escFw.loaded || !list.length) return;
    if (!confirm(`Flash ${escFw.loaded.name} to ESC ${list.map((i) => i + 1).join(', ')}?\n\nA backup of all ESCs is saved first. Your settings and startup song are put back after.\nProps off. Don't unplug the battery or USB until it says done.`)) return;
    escFw.flashing = true;
    escFw.msg = undefined;
    render();
    try {
      const r = await window.omni.escFwFlash(list);
      if (escRead) {
        escRead = { ...escRead, escs: escRead.escs.map((x) => ({ ...x, info: r.escs.find((y) => y.index === x.index) ?? x.info })), mismatches: r.mismatches };
      }
      escSongs = [];
      const done = r.results.filter((x) => x.ok);
      const reset = [...new Set(done.flatMap((x) => x.reset ?? []))];
      const bad = r.results.find((x) => !x.ok);
      escFw.msg = bad
        ? { kind: 'stop', text: `${bad.error} ${done.length ? `ESC ${done.map((x) => x.index + 1).join(', ')} flashed fine.` : ''} Don't fly. Flash the ESC that failed again: it starts its bootloader even after a cut-off flash.` }
        : { kind: 'ok', text: `Flashed ESC ${done.map((x) => x.index + 1).join(', ')}. Settings and song carried over${reset.length ? `, except these, which went back to the new firmware's default: ${reset.join(', ')}` : ''}. Backup: ${r.backup}` };
    } catch (e) {
      escFw.msg = { kind: 'stop', text: escErr(e) };
    } finally {
      escFw.flashing = false;
      escFw.progress = undefined;
      render();
    }
  });
}

// ---- ESC restore from backup ----
const escRest: { list?: Array<{ name: string; at: string; escs: number }>; sel?: string; plan?: { changes: string[]; errors: string[] }; busy?: boolean; msg?: { kind: 'ok' | 'warn' | 'stop'; text: string }; tried?: boolean; changeDir?: boolean } = {};

function escRestoreCard(infos: EscInfoRow[], pending: number): string {
  if (!infos.length) return '';
  const list = escRest.list ?? [];
  const plan = escRest.plan;
  return `<div class="card"><h3>Restore from an ESC backup</h3>
    <p class="muted small-text">The app saves every ESC's settings before any write or flash. Pick one to put back. It only works for the same Bluejay version.</p>
    <label class="small-text"><input type="checkbox" id="escr-dir" ${escRest.changeDir ? '' : 'checked'} ${myQuad?.lockMotorDirection ? 'disabled' : ''}> Keep the motor direction as it is now${myQuad?.lockMotorDirection ? ' (locked in your My quad profile)' : ' (untick to take it from the backup too; check each motor spins the right way after)'}</label>
    ${list.length ? `<div class="row"><select id="escr-sel"><option value="">Pick a backup…</option>${list.map((b) => `<option value="${esc(b.name)}" ${b.name === escRest.sel ? 'selected' : ''}>${esc(when(b.at))} (${b.escs} ESCs)</option>`).join('')}</select>
      <button id="escr-go" ${plan && !plan.errors.length && plan.changes.length && !escRest.busy && !pending ? '' : 'disabled'}>${escRest.busy ? 'Restoring…' : 'Restore'}</button></div>` : `<p class="muted">${escRest.list ? 'No ESC backups yet. One is saved before every ESC write.' : 'Loading…'}</p>`}
    ${plan ? (plan.errors.length ? `<div class="problem stop">${esc(plan.errors.join(' '))}</div>` : plan.changes.length ? `<ul class="changes small-text">${plan.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '<p class="small-text">Your ESCs already match this backup.</p>') : ''}
    ${pending ? '<p class="muted small-text">Write or undo your setting edits first.</p>' : ''}
    ${escRest.msg ? `<div class="problem ${escRest.msg.kind === 'ok' ? 'info' : escRest.msg.kind}">${esc(escRest.msg.text)}</div>` : ''}</div>`;
}

function wireEscRestore() {
  if (!document.getElementById('escr-sel') && !escRest.list && !escRest.tried && escInfos().length) {
    escRest.tried = true;
    window.omni.escBackups().then((l) => { escRest.list = l; if (activeTab === 'esc') render(); }).catch(() => { escRest.list = []; });
  }
  document.getElementById('escr-sel')?.addEventListener('change', async (e) => {
    escRest.sel = (e.target as HTMLSelectElement).value || undefined;
    escRest.plan = undefined;
    escRest.msg = undefined;
    if (escRest.sel) escRest.plan = await window.omni.escRestorePlan(escRest.sel, !escRest.changeDir).catch((err) => ({ changes: [], errors: [escErr(err)] }));
    render();
  });
  document.getElementById('escr-dir')?.addEventListener('change', async (e) => {
    escRest.changeDir = !(e.target as HTMLInputElement).checked;
    if (escRest.sel) escRest.plan = await window.omni.escRestorePlan(escRest.sel, !escRest.changeDir).catch((err) => ({ changes: [], errors: [escErr(err)] }));
    render();
  });
  document.getElementById('escr-go')?.addEventListener('click', async () => {
    if (!escRest.sel || !escRest.plan) return;
    if (!confirm(`Restore these ESC settings?\n\n${escRest.plan.changes.join('\n')}\n\nA backup of the ESCs as they are now is saved first. Props off.`)) return;
    escRest.busy = true;
    render();
    try {
      const r = await window.omni.escRestore(escRest.sel, !escRest.changeDir);
      if (r.escs && escRead) escRead = { ...escRead, escs: escRead.escs.map((x) => ({ ...x, info: r.escs!.find((y) => y.index === x.index) ?? x.info })), mismatches: r.mismatches ?? [] };
      escSongs = [];
      escRest.msg = r.ok ? { kind: 'ok', text: r.message ?? `Restored. Backup of the previous settings: ${r.backup}` } : { kind: 'stop', text: r.errors.join(' ') };
      escRest.plan = undefined;
      escRest.list = undefined;
      escRest.tried = false;
    } catch (e) {
      escRest.msg = { kind: 'stop', text: escErr(e) };
    }
    escRest.busy = false;
    render();
  });
}

function wireEsc() {
  wireEscFw();
  wireEscRestore();
  if (!presets.length && document.getElementById('song-preset')) {
    window.omni.melodyPresets().then((p) => {
      presets = p.presets;
      presetNote = p.note;
      if (activeTab === 'esc') render();
    }).catch(() => undefined);
  }
  document.querySelectorAll<HTMLTextAreaElement>('textarea.song').forEach((ta) =>
    ta.addEventListener('input', () => {
      const i = Number(ta.dataset.i);
      if (songSame) escSongs = escSongs.map(() => ta.value);
      else escSongs[i] = ta.value;
      checkSongs();
      const n = escPendingCount();
      const w = document.getElementById('esc-write') as HTMLButtonElement | null;
      if (w) {
        w.disabled = !n;
        w.textContent = `Write settings${n ? ` (${n})` : ''}`;
      }
      const u = document.getElementById('esc-undo') as HTMLButtonElement | null;
      if (u) u.disabled = !n;
    }),
  );
  document.getElementById('song-preset')?.addEventListener('change', (ev) => {
    const p = presets[Number((ev.target as HTMLSelectElement).value)];
    if (!p) return;
    // Multi-part songs: part 1 on ESC 1 and so on, like ESC Configurator (repeats if there are fewer parts).
    if (p.tracks.length > 1) songSame = false;
    escSongs = escSongs.map((_, i) => (p.tracks.length > 1 ? p.tracks[i % p.tracks.length] : songSame || i === 0 ? p.tracks[0] : escSongs[i]));
    render();
  });
  document.getElementById('song-same')?.addEventListener('change', (ev) => {
    songSame = (ev.target as HTMLInputElement).checked;
    if (songSame) escSongs = escSongs.map(() => escSongs[0] ?? '');
    render();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-songreset]').forEach((b) =>
    b.addEventListener('click', () => {
      const infos = escRead?.escs.flatMap((e) => (e.info ? [e.info] : [])) ?? [];
      const orig = (k: number) => (infos[k]?.melody?.rtttl && !/:\s*$/.test(infos[k].melody!.rtttl) ? infos[k].melody!.rtttl : '');
      const i = Number(b.dataset.songreset);
      if (songSame) escSongs = escSongs.map((_, k) => orig(k));
      else escSongs[i] = orig(i);
      render();
    }),
  );
  if (document.querySelector('textarea.song')) checkSongs();
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.esc-in').forEach((el) =>
    el.addEventListener('change', () => {
      const v = Number(el.value);
      if (el.dataset.common) escCommon[el.dataset.common] = v;
      else if (el.dataset.ind) (escInd[Number(el.dataset.esc)] ??= {})[el.dataset.ind] = v;
      escMsg = undefined;
      render();
    }),
  );
  document.getElementById('esc-undo')?.addEventListener('click', () => {
    escCommon = {};
    escInd = {};
    escSongs = [];
    escMsg = undefined;
    render();
  });
  document.getElementById('esc-write')?.addEventListener('click', async () => {
    const edits = escEdits();
    const plan = await window.omni.planEsc(edits);
    if (plan.errors.length) {
      escMsg = { kind: 'stop', text: plan.errors.join(' ') };
      render();
      return;
    }
    if (!plan.changes.length) {
      escMsg = { kind: 'ok', text: 'Nothing to change.' };
      render();
      return;
    }
    if (!confirm(`Write these changes to the ESCs?\n\n${plan.changes.join('\n')}\n\nA backup of all ESCs is saved first. Props off, and don't unplug the battery while it writes.`)) return;
    escWriting = true;
    render();
    try {
      const r = await window.omni.writeEsc(edits);
      if (r.escs) escRead = { escs: r.escs.map((info) => ({ index: info.index, info })), mismatches: r.mismatches ?? [] };
      escCommon = {};
      escInd = {};
      escSongs = [];
      escMsg = r.ok
        ? { kind: 'ok', text: `${r.message ?? 'Written and checked.'}${r.backup ? ` Backup saved: ${r.backup}` : ''}` }
        : { kind: 'stop', text: r.errors.join(' ') + (r.backup ? ` Backup of the old settings: ${r.backup}` : '') };
    } catch (err) {
      escMsg = { kind: 'stop', text: String((err as Error)?.message ?? err) };
    } finally {
      escWriting = false;
      render();
    }
  });
  document.getElementById('esc-read')?.addEventListener('click', async () => {
    escReading = true;
    escMsg = undefined;
    render();
    try {
      escRead = await window.omni.readEscs();
      escSongs = [];
      escCommon = {};
      escInd = {};
    } catch (err) {
      escRead = { escs: [{ index: 0, error: String((err as Error)?.message ?? err) }], mismatches: [] };
    } finally {
      escReading = false;
      render();
    }
  });
  document.querySelectorAll<HTMLButtonElement>('.melody-play').forEach((b) => b.addEventListener('click', () => playRtttl(escSongs[Number(b.dataset.i)] ?? '')));
}

let audio: AudioContext | undefined;
/** Plays an RTTTL tune on the PC speaker (square wave, like an ESC). */
function playRtttl(rtttl: string) {
  const [, defs = '', body = ''] = rtttl.split(':');
  const d: Record<string, number> = { d: 4, o: 6, b: 63 };
  for (const kv of defs.split(',')) {
    const [k, v] = kv.split('=');
    if (k && v) d[k.trim()] = Number(v);
  }
  const whole = (60 / d.b) * 4;
  audio = audio ?? new AudioContext();
  let t = audio.currentTime + 0.05;
  const names = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  for (const raw of body.split(',')) {
    const m = raw.trim().toLowerCase().match(/^(\d*)([a-gp]#?)(\.?)(\d?)(\.?)$/);
    if (!m) continue;
    let len = whole / Number(m[1] || d.d);
    if (m[3] || m[5]) len *= 1.5;
    if (m[2] !== 'p') {
      const oct = Number(m[4] || d.o);
      const freq = 261.63 * Math.pow(2, (names.indexOf(m[2]) + (oct - 4) * 12) / 12);
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.value = 0.05;
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + len * 0.95);
    }
    t += len;
  }
}

function cliTab(): string {
  return `<h2>CLI</h2>
    <p class="muted">Same commands as Betaflight's CLI. Paste a block and each line goes as its own command. Your locked settings are refused, and save asks for a confirm.</p>
    <div id="cli-out" class="cli-out">${cliLog.join('\n')}</div>
    <div class="cli-in"><input id="cli-line" placeholder="${state.mode === 'betaflight' ? 'Type a command, e.g. get rpm_filter' : 'Connect in Betaflight mode first'}" ${state.mode === 'betaflight' ? '' : 'disabled'}>
    <button id="cli-send" ${state.mode === 'betaflight' ? '' : 'disabled'}>Send</button></div>
    ${cliPending.length ? `<div class="card cli-pending"><h3>From ${esc(cliPendingFrom)}, waiting for you</h3>
      <p class="muted">Read each line first. Nothing is sent until you press a button, the usual checks still apply, and nothing is saved until you type save.</p>
      <pre class="mono">${esc(cliPending.join('\n'))}</pre>
      <button id="cli-pend-next" ${state.mode === 'betaflight' ? '' : 'disabled'}>Send next line</button>
      <button id="cli-pend-all" ${state.mode === 'betaflight' ? '' : 'disabled'}>Send all ${cliPending.length}</button>
      <button id="cli-pend-clear">Clear</button></div>` : ''}`;
}

function placeholder(label: string, phase?: string): string {
  return `<h2>${esc(label)}</h2><div class="card"><p class="muted">This tab arrives in ${esc(phase ?? 'a later update')}.</p></div>`;
}

function render() {
  stopLivePolling();
  if (activeTab !== 'logs' && viewer.playing) stopViewer();
  if (mt.active && (activeTab !== 'motors' || state.mode !== 'betaflight' || !liveOn)) void stopMotorTest('Motor test stopped: you left the Motors tab.');
  stop3d();
  if (state.mode !== 'betaflight') liveOn = false;
  renderTabs();
  renderTopbar();
  const tab = TABS.find((t) => t !== 'sep' && t.id === activeTab) as { id: string; label: string; phase?: string };
  const asyncTabs: Record<string, () => Promise<string>> = {
    configuration: () => settingsTab('configuration'),
    receiver: () => settingsTab('receiver'),
    power: () => settingsTab('power'),
    failsafe: () => settingsTab('failsafe'),
    blackbox: () => settingsTab('blackbox'),
    motors: () => settingsTab('motors'),
    osd: () => settingsTab('osdsettings'),
    gps: () => settingsTab('gps'),
    vtx: () => settingsTab('vtx'),
    ledstrip: () => settingsTab('ledstrip'),
    adjustments: adjustmentsTab,
    ports: portsTab,
    modes: modesTab,
    pid: pidTab, home: homeTab, backups: backupsTab, journal: journalTab, build: buildTab, build3d: build3dTab, wiring: wiringTab, presets: presetsTab, logs: logsTab, firmware: firmwareTab };
  if (asyncTabs[tab.id]) {
    const want = tab.id;
    $('content').innerHTML = `<h2>${esc(tab.label)}</h2><p class="muted">Loading…</p>`;
    asyncTabs[tab.id]()
      .then((html) => {
        if (activeTab !== want) return;
        $('content').innerHTML = html;
        renderTopbar();
        wireLibrary();
        wireTune();
        wireCfg();
        wireLive();
        wire3d();
        wireParts();
        wireMyQuad();
        wireLook();
        wireMotorWizard();
        wirePresets();
        wireFirmware();
        wireExtraTabs();
        wireWiring();
        wireSavedQuads();
        decorateCompat();
      })
      .catch((err) => {
        if (activeTab === want) $('content').innerHTML = `<h2>${esc(tab.label)}</h2><div class="problem stop">${esc(String(err?.message ?? err))}</div>`;
      });
    return;
  }
  const html = tab.id === 'setup' ? setupTab() : tab.id === 'sensors' ? sensorsTab() : tab.id === 'esc' ? escTab() : tab.id === 'radio' ? radioTab() : tab.id === 'elrs' ? elrsTab() : tab.id === 'cli' ? cliTab() : placeholder(tab.label, tab.phase);
  $('content').innerHTML = html;
  decorateCompat();
  wireLive();
  wireExtraTabs();
  document.getElementById('open-backups')?.addEventListener('click', () => window.omni.openBackups());
  wireEsc();
  wireRadio();
  wireElrs();
  const send = document.getElementById('cli-send');
  const input = document.getElementById('cli-line') as HTMLInputElement | null;
  if (send && input) {
    input.value = cliDraft;
    input.addEventListener('input', () => (cliDraft = input.value));
    const go = () => {
      const line = input.value;
      input.value = '';
      cliDraft = '';
      queueCli(line);
    };
    send.addEventListener('click', go);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    // A one-line box drops line breaks on paste, which glued a pasted block into one bad command.
    // Catch the paste, send each full line as its own command (save etc. still ask), and keep any
    // unfinished last line in the box so it can be checked before Enter.
    input.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text') ?? '';
      if (!/[\r\n]/.test(text)) return;
      e.preventDefault();
      const before = input.value.slice(0, input.selectionStart ?? input.value.length);
      const after = input.value.slice(input.selectionEnd ?? input.value.length);
      const parts = (before + text + after).split(/\r?\n|\r/);
      const last = /[\r\n]\s*$/.test(text) && !after ? '' : parts.pop() ?? '';
      for (const l of cliLines(parts.join('\n'))) queueCli(l);
      input.value = last;
      cliDraft = last;
    });
    input.focus();
    const out = $('cli-out');
    out.scrollTop = out.scrollHeight;
  }
  document.getElementById('cli-pend-next')?.addEventListener('click', () => {
    const line = cliPending.shift();
    if (line) queueCli(line);
    render();
  });
  document.getElementById('cli-pend-all')?.addEventListener('click', () => {
    for (const line of cliPending.splice(0)) queueCli(line);
    render();
  });
  document.getElementById('cli-pend-clear')?.addEventListener('click', () => {
    cliPending = [];
    render();
  });
}

// ---------------- Sensors, Setup model, GPS, VTX, Adjustments, LED Strip, motor test ----------------

const AUX_NAMES = Array.from({ length: 12 }, (_, i) => `AUX${i + 1}`);

/** Sensor history for the graphs (Configurator's Sensors tab). */
const sens: { gyro: number[][]; acc: number[][]; alt: number[]; scaleGyro: number; scaleAcc: number } = { gyro: [], acc: [], alt: [], scaleGyro: 500, scaleAcc: 2 };
const SENS_POINTS = 300;
let attNow: { roll: number; pitch: number; yaw: number } | undefined;
let yawOffset = 0;
let accCalMsg: { kind: 'ok' | 'warn' | 'stop'; text: string } | undefined;

function sensorsTab(): string {
  if (state.mode !== 'betaflight') return notConnected('Sensors');
  const graph = (id: string, title: string, unit: string, scaleId: string, scales: number[], cur: number) => `<div class="card"><h3>${title}</h3>
    <div class="row"><label>Scale: <select id="${scaleId}">${scales.map((x) => `<option value="${x}" ${x === cur ? 'selected' : ''}>±${x} ${unit}</option>`).join('')}</select></label>
    <span class="small-text" id="${id}-now"></span></div><canvas class="sensor-graph" id="${id}" width="900" height="200"></canvas>
    <div class="legend small-text"><span class="l-x">■ X (roll)</span> <span class="l-y">■ Y (pitch)</span> <span class="l-z">■ Z (yaw)</span></div></div>`;
  return `<h2>Sensors</h2>${liveCard('sensors')}
    ${graph('g-gyro', 'Gyroscope', 'deg/s', 'g-gyro-scale', [50, 100, 250, 500, 1000, 2000], sens.scaleGyro)}
    ${graph('g-acc', 'Accelerometer', 'g', 'g-acc-scale', [0.5, 1, 2, 4, 8, 16], sens.scaleAcc)}
    <div class="card"><h3>Barometer (DPS310)</h3><p class="small-text" id="g-alt-now">-</p><canvas class="sensor-graph" id="g-alt" width="900" height="120"></canvas></div>
    <p class="muted small-text">Same as Configurator's Sensors tab. Sitting still, gyro lines should be flat near 0 and the accelerometer Z near 1 g. Tap the frame to see the gyro react.</p>`;
}

function drawGraph(id: string, series: number[][], range: number, colors: string[]) {
  const c = document.getElementById(id) as HTMLCanvasElement | null;
  if (!c) return;
  const g = c.getContext('2d')!;
  const w = c.width;
  const h = c.height;
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(128,128,128,0.35)';
  g.lineWidth = 1;
  for (const f of [0.25, 0.5, 0.75]) {
    g.beginPath();
    g.moveTo(0, h * f);
    g.lineTo(w, h * f);
    g.stroke();
  }
  g.lineWidth = 2;
  series.forEach((pts, k) => {
    g.strokeStyle = colors[k];
    g.beginPath();
    pts.forEach((v, i) => {
      const x = (i / (SENS_POINTS - 1)) * w;
      const y = h / 2 - (Math.max(-range, Math.min(range, v)) / range) * (h / 2 - 2);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
  });
}

const AXIS_COLORS = ['#e5534b', '#57ab5a', '#539bf5'];

function onLiveSample(tab: string, s: LiveSampleT) {
  if (tab === 'radio') radioLive(s);
  if (tab === 'sensors') {
    const push = (arr: number[][], v: number[]) => {
      for (let k = 0; k < 3; k++) {
        (arr[k] ??= []).push(v[k] ?? 0);
        if (arr[k].length > SENS_POINTS) arr[k].shift();
      }
    };
    if (s.imu) {
      push(sens.gyro, s.imu.gyro);
      push(sens.acc, s.imu.acc);
      drawGraph('g-gyro', sens.gyro, sens.scaleGyro, AXIS_COLORS);
      drawGraph('g-acc', sens.acc, sens.scaleAcc, AXIS_COLORS);
      const gn = document.getElementById('g-gyro-now');
      if (gn) gn.textContent = `X ${s.imu.gyro[0]} · Y ${s.imu.gyro[1]} · Z ${s.imu.gyro[2]} deg/s`;
      const an = document.getElementById('g-acc-now');
      if (an) an.textContent = `X ${s.imu.acc[0].toFixed(2)} · Y ${s.imu.acc[1].toFixed(2)} · Z ${s.imu.acc[2].toFixed(2)} g`;
    }
    if (s.altitude) {
      sens.alt.push(s.altitude.altitudeM);
      if (sens.alt.length > SENS_POINTS) sens.alt.shift();
      const lo = Math.min(...sens.alt);
      const hi = Math.max(...sens.alt);
      const mid = (lo + hi) / 2;
      drawGraph('g-alt', [sens.alt.map((v) => v - mid)], Math.max(0.5, (hi - lo) / 2 + 0.1), ['#c69026']);
      const t = document.getElementById('g-alt-now');
      if (t) t.textContent = `Altitude ${s.altitude.altitudeM.toFixed(2)} m (relative to where it powered up)`;
    }
  } else if (tab === 'setup' && s.attitude) {
    attNow = s.attitude;
    const m = document.getElementById('quad-model');
    if (m) m.style.transform = quadTransform(s.attitude);
    const t = document.getElementById('att-now');
    if (t) t.textContent = `Roll ${s.attitude.roll.toFixed(1)}° · Pitch ${s.attitude.pitch.toFixed(1)}° · Heading ${Math.round((s.attitude.yaw - yawOffset + 360) % 360)}°`;
  } else if (tab === 'gps' && s.gps) {
    const box = document.getElementById('gps-live');
    if (box) box.outerHTML = gpsLiveHtml(s.gps);
  } else if (tab === 'motors' && s.motors) {
    s.motors.slice(0, 4).forEach((v, i) => {
      const t = document.getElementById(`mt-out-${i}`);
      if (t) t.textContent = v ? String(v) : '-';
    });
  }
}

function quadTransform(a: { roll: number; pitch: number; yaw: number }): string {
  // Look from behind and above, like Configurator's model.
  return `rotateX(60deg) rotateZ(${-(a.yaw - yawOffset)}deg) rotateY(${a.roll}deg) rotateX(${a.pitch}deg)`;
}

function quadSvg(): string {
  const prop = (x: number, y: number, n: number) => `<circle cx="${x}" cy="${y}" r="34" class="prop"/><text x="${x}" y="${y + 6}" text-anchor="middle" class="propn">${n}</text>`;
  return `<svg viewBox="0 0 200 200" width="220" height="220">
    <line x1="40" y1="40" x2="160" y2="160" class="arm"/><line x1="160" y1="40" x2="40" y2="160" class="arm"/>
    ${prop(160, 160, 1)}${prop(160, 40, 2)}${prop(40, 160, 3)}${prop(40, 40, 4)}
    <rect x="78" y="72" width="44" height="56" rx="6" class="body"/><path d="M100 50 L112 74 L88 74 Z" class="nose"/></svg>`;
}

function attitudeCard(): string {
  if (state.mode !== 'betaflight') return '';
  const a = attNow ?? { roll: 0, pitch: 0, yaw: 0 };
  return `<div class="card"><h3>Quad model and accelerometer</h3>
    ${liveCard('setup').replace(/^<div class="card"><h3>[^<]*<\/h3>/, '').replace(/<\/div>$/, '')}
    <div class="model-wrap"><div id="quad-model" class="quad-model" style="transform:${quadTransform(a)}">${quadSvg()}</div></div>
    <p class="small-text" id="att-now">${liveOn ? '' : 'Start the live model to see the quad move.'}</p>
    <div class="row"><button id="att-reset" ${liveOn ? '' : 'disabled'}>Reset heading</button>
    <button id="acc-cal" ${liveOn ? '' : 'disabled'}>Calibrate accelerometer</button></div>
    <p class="muted small-text">Angle mode uses the accelerometer to know what "level" is. If the quad drifts in Angle mode, put it on a flat, level surface, don't touch it, and calibrate. The FC saves it by itself. Numbers on the props are Betaflight's motor numbers.</p>
    ${accCalMsg ? `<div class="problem ${accCalMsg.kind === 'ok' ? 'info' : accCalMsg.kind}">${esc(accCalMsg.text)}</div>` : ''}</div>`;
}

function gpsLiveHtml(g?: LiveSampleT['gps']): string {
  if (!g) return '<div id="gps-live" class="small-text muted">Waiting for GPS data…</div>';
  return `<div id="gps-live"><table class="kv"><tr><td>Fix</td><td>${g.fix ? '<b class="good">3D fix</b>' : '<span class="bad">No fix</span>'}</td></tr>
    <tr><td>Satellites</td><td>${g.sats}</td></tr>
    <tr><td>Position</td><td>${g.fix ? `${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}` : '-'}</td></tr>
    <tr><td>Altitude</td><td>${g.altM} m</td></tr><tr><td>Speed</td><td>${(g.speedMs * 3.6).toFixed(1)} km/h</td></tr>
    <tr><td>Heading</td><td>${g.courseDeg.toFixed(0)}°</td></tr></table>
    ${!g.fix && g.sats === 0 ? '<p class="muted small-text">No satellites: either no GPS is connected, or it needs open sky for a few minutes.</p>' : ''}</div>`;
}

// ---- Video Transmitter ----
function vtxRangesNow(): VtxRangeT[] {
  if (!cfg.vtxR) cfg.vtxR = (cfg.data!.extra?.vtxRanges ?? []).map((r) => ({ ...r }));
  return cfg.vtxR;
}
function vtxChanged(): VtxRangeT[] {
  return (cfg.vtxR ?? []).filter((r) => JSON.stringify(r) !== JSON.stringify(cfg.data!.extra?.vtxRanges.find((x) => x.index === r.index)));
}
function vtxPowChanged(): boolean {
  const t = cfg.data?.extra?.vtxTable;
  return !!cfg.vtxPow && !!t && (cfg.vtxPow.values.join(' ') !== t.powerValues.join(' ') || cfg.vtxPow.labels.join(' ') !== t.powerLabels.join(' '));
}
function vtxPending(): number {
  return vtxChanged().length + (vtxPowChanged() ? 1 : 0);
}

/** Like the Modes tab, but for `vtx` rules: a switch range picks power (and optionally band/channel). */
function vtxSwitchCard(t: VtxTableT): string {
  const all = vtxRangesNow();
  const labels = cfg.vtxPow?.labels ?? t.powerLabels;
  const shown = all.filter((r) => r.end > r.start || (cfg.data!.extra?.vtxRanges.find((x) => x.index === r.index)?.end ?? 0) > (cfg.data!.extra?.vtxRanges.find((x) => x.index === r.index)?.start ?? 0));
  const sel = (k: string, idx: number, v: number, opts: Array<[number, string]>) => `<select data-vtxr="${idx}" data-k="${k}">${opts.map(([n, l]) => `<option value="${n}" ${n === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const rows = shown.map((r) => {
    const c = cfg.data!.extra?.vtxRanges.find((x) => x.index === r.index);
    const ch = c && JSON.stringify(c) !== JSON.stringify(r) ? ' class="changed"' : '';
    const locked = lockedAux(r.auxChannel);
    const bandOpts: Array<[number, string]> = [[0, 'no change'], ...t.bands.map((b) => [b.number, `${b.letter}: ${b.name}`] as [number, string])];
    const chOpts: Array<[number, string]> = [[0, 'no change'], ...Array.from({ length: t.channels }, (_, i) => [i + 1, String(i + 1)] as [number, string])];
    const powOpts: Array<[number, string]> = [[0, 'no change'], ...labels.map((l, i) => [i + 1, l] as [number, string])];
    return `<tr${ch}><td>#${r.index + 1}</td>
      <td>When ${sel('auxChannel', r.index, r.auxChannel, AUX_NAMES.map((n, i) => [i, n]))} is between
        <input type="number" class="num" step="25" min="900" max="2100" value="${r.start}" data-vtxr="${r.index}" data-k="start"> and
        <input type="number" class="num" step="25" min="900" max="2100" value="${r.end}" data-vtxr="${r.index}" data-k="end"></td>
      <td>power ${sel('power', r.index, r.power, powOpts)}</td>
      <td>band ${sel('band', r.index, r.band, bandOpts)} channel ${sel('channel', r.index, r.channel, chOpts)}</td>
      <td><button class="small" data-vtxroff="${r.index}">Remove</button>${locked ? ' <span class="deny small-text">locked AUX</span>' : ''}</td></tr>`;
  }).join('');
  return `<div class="card"><h3>Power on a switch</h3>
    <p class="muted small-text">These rules change the VTX from a switch in flight (the <code>vtx</code> lines). Pick what each switch range sets: usually just power, with band and channel on "no change". Your radio's switch positions are roughly 1000, 1500 and 2000.</p>
    ${rows ? `<table class="kv adj-table">${rows}</table>` : '<p class="muted">No switch rules.</p>'}
    <div class="row"><button id="vtxr-add" ${all.some((r) => !(r.end > r.start)) ? '' : 'disabled'}>Add rule</button></div>
    ${lockedAuxText() ? `<p class="muted small-text">Locked in your My quad profile: ${esc(lockedAuxText())}. Rules can't use those.</p>` : ''}</div>`;
}

function vtxPowerEditor(t: VtxTableT): string {
  const p = cfg.vtxPow ?? { values: [...t.powerValues], labels: [...t.powerLabels] };
  const n = p.labels.length;
  return `<h4>Power levels</h4>
    <p class="muted small-text">Each level has a label (what you see, max 3 characters) and a value (what's sent to the VTX: milliwatts for most SmartAudio 2.1 and Tramp VTXs, a level number for older ones). Only change values to what your VTX's manual or table preset says.</p>
    <table class="kv small-text${vtxPowChanged() ? ' changed' : ''}"><tr><th>Level</th>${p.labels.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr>
    <tr><td>Label</td>${p.labels.map((l, i) => `<td><input class="num" style="width:60px" maxlength="3" value="${esc(l)}" data-vtxpow="${i}" data-k="labels"></td>`).join('')}</tr>
    <tr><td>Value</td>${p.values.map((v, i) => `<td><input type="number" class="num" style="width:70px" min="0" max="65535" value="${v}" data-vtxpow="${i}" data-k="values"></td>`).join('')}</tr></table>
    <div class="row"><button class="small" id="vtxpow-add" ${n >= 8 ? 'disabled' : ''}>Add level</button><button class="small" id="vtxpow-remove" ${n <= 1 ? 'disabled' : ''}>Remove last level</button></div>`;
}

interface VtxPlanR { picks: Array<{ freq: number; options: Array<{ band: string; bandNumber?: number; channel: number; freq: number }> }>; taken: number[]; minGapMhz: number; imd: number; rating: string; notes: string[]; standard: boolean; mine?: { gap: number; imd: number; ok: boolean; text: string } }
const vplan: { pilots: number; taken: string; ism: boolean; result?: VtxPlanR; key?: string; busy?: boolean } = { pilots: 3, taken: '', ism: true };

/** Channel planner for flying with friends: spread-out channels without IMD ghosting. */
function vtxPlanCard(t: VtxTableT | undefined, myFreq?: number): string {
  const taken = vplan.taken.split(/[\s,;]+/).map(Number).filter((f) => f >= 5000 && f <= 6100);
  const bands = t?.bands.map((b) => ({ letter: b.letter, number: b.number, freqs: b.freqs }));
  const key = JSON.stringify([bands, vplan.pilots, taken, vplan.ism, myFreq]);
  if (vplan.key !== key && !vplan.busy) {
    vplan.busy = true;
    void window.omni.vtxPlan(bands, { pilots: vplan.pilots, taken, preferIsm: vplan.ism, mine: myFreq })
      .then((r) => { vplan.result = r; vplan.key = key; if (activeTab === 'vtx') render(); })
      .catch(() => { vplan.key = key; })
      .finally(() => (vplan.busy = false));
  }
  const r = vplan.result;
  const word: Record<string, string> = { great: '✅ Great: far apart, no ghosting', good: '🟢 Good', ok: '🟡 OK: some interference likely', crowded: '🔶 Crowded: expect interference' };
  const canSet = !!t && !!r && !r.standard;
  const picks = r ? r.picks.map((p, i) => {
    const opts = p.options.map((o) => `${esc(o.band)}${o.channel}`).join(' / ');
    const o = p.options.find((x) => x.bandNumber);
    return `<tr><td>Pilot ${i + 1}</td><td><b>${p.freq} MHz</b></td><td>${opts}</td><td>${canSet && o ? `<button class="small" data-vtxpick="${o.bandNumber},${o.channel}">Put on my quad</button>` : ''}</td></tr>`;
  }).join('') : '';
  return `<div class="card"><h3>Channel planner (flying with friends)</h3>
    <p class="muted small-text">Picks channels that are far apart and don't mix into "ghost" signals (intermodulation, IMD), which happens when two video transmitters combine and land on a third pilot's channel.${r?.standard ? ' Uses the standard A, B, E, F and Raceband channels because this quad has no VTX table loaded.' : ' Uses the channels in this quad\'s VTX table.'}</p>
    <div class="row"><label>Pilots who need a channel <select id="vp-pilots">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option ${n === vplan.pilots ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Already taken (MHz) <input id="vp-taken" placeholder="e.g. 5800, 5880" value="${esc(vplan.taken)}" style="width:160px"></label>
      <label class="chk"><input type="checkbox" id="vp-ism" ${vplan.ism ? 'checked' : ''}> Stay in 5725-5875 MHz</label></div>
    ${r ? `<table class="list small-text"><tr class="muted"><td></td><td>Frequency</td><td>Band and channel</td><td></td></tr>${picks}</table>
    <p class="small-text">${word[r.rating] ?? esc(r.rating)} · closest pair ${r.minGapMhz} MHz apart · IMD ${r.imd} (0 is clean)</p>
    ${r.mine ? `<p class="small-text">Your quad now (${myFreq} MHz) against the taken channels: ${r.mine.ok ? '✅' : '🔶'} ${esc(r.mine.text)}</p>` : ''}
    <ul class="small-text muted">${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}<li>Rules differ by country: check which channels and power levels are allowed where you fly.</li></ul>
    ${canSet ? '<p class="muted small-text">"Put on my quad" sets band and channel above as edits; Apply and Save as usual, then set your goggles to the same channel.</p>' : ''}` : '<p class="muted small-text">Working it out…</p>'}</div>`;
}

function vtxCard(): string {
  const t = cfg.data!.extra?.vtxTable;
  const v = (n: string) => Number(cfg.edits[n] ?? cfg.data!.values[n] ?? 0);
  const band = v('vtx_band');
  const ch = v('vtx_channel');
  const pw = v('vtx_power');
  if (!t || !t.bands.length) {
    return `<div class="card"><h3>VTX table</h3><p>This FC has no VTX table, so band, channel and power can't be picked by name. Load the VTX table preset for your VTX (Presets tab) or paste it in the CLI.</p></div>${vtxPlanCard(undefined)}`;
  }
  const freq = band ? t.bands.find((b) => b.number === band)?.freqs[ch - 1] : v('vtx_freq');
  const chg = (n: string) => (cfg.edits[n] !== undefined && cfg.edits[n] !== cfg.data!.values[n] ? ' changed' : '');
  const ranges = (cfg.data!.extra?.vtxRanges ?? []).filter((r) => r.end > r.start);
  const powName = (p: number) => t.powerLabels[p - 1] ?? (p ? `level ${p}` : 'no change');
  return `<div class="card"><h3>Band, channel and power</h3>
    <table class="kv tunekv">
    <tr><td>Band</td><td><select class="tune${chg('vtx_band')}" data-cfg="vtx_band"><option value="0" ${band === 0 ? 'selected' : ''}>Frequency mode (no band)</option>${t.bands.map((b) => `<option value="${b.number}" ${b.number === band ? 'selected' : ''}>${esc(b.letter)}: ${esc(b.name)}</option>`).join('')}</select></td></tr>
    <tr><td>Channel</td><td><select class="tune${chg('vtx_channel')}" data-cfg="vtx_channel" ${band ? '' : 'disabled'}>${Array.from({ length: t.channels }, (_, i) => i + 1).map((c) => { const f = t.bands.find((b) => b.number === band)?.freqs[c - 1]; return `<option value="${c}" ${c === ch ? 'selected' : ''} ${band && !f ? 'disabled' : ''}>${c}${f ? ` (${f} MHz)` : ''}</option>`; }).join('')}</select></td></tr>
    <tr><td>Power</td><td><select class="tune${chg('vtx_power')}" data-cfg="vtx_power">${t.powerLabels.map((l, i) => `<option value="${i + 1}" ${i + 1 === pw ? 'selected' : ''}>${esc(l)}${t.powerValues[i] !== undefined ? ` (${t.powerValues[i]})` : ''}</option>`).join('')}</select></td></tr>
    <tr><td>Frequency</td><td><b>${freq ? `${freq} MHz` : '-'}</b></td></tr></table>
    <p class="muted small-text">Match this on your goggles. For park flying, 25 mW is plenty and keeps you from blocking other pilots.</p></div>
    ${vtxPlanCard(t, freq || undefined)}
    ${vtxSwitchCard(t)}
    <div class="card"><h3>VTX table</h3><table class="kv small-text"><tr><th>Band</th>${Array.from({ length: t.channels }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr>
    ${t.bands.map((b) => `<tr><td>${esc(b.letter)} ${esc(b.name)}</td>${Array.from({ length: t.channels }, (_, i) => `<td>${b.freqs[i] || '-'}</td>`).join('')}</tr>`).join('')}</table>
    ${vtxPowerEditor(t)}
    <div class="row"><button id="vtx-info">Ask the VTX (vtx_info)</button></div>${cfg.vtxInfo !== undefined ? `<pre class="cli-out small-pre">${esc(cfg.vtxInfo)}</pre>` : ''}</div>`;
}

// ---- LED strip ----
function ledsNow(): LedT[] {
  if (!cfg.leds) cfg.leds = (cfg.data!.extra?.leds ?? []).map((l) => ({ ...l }));
  return cfg.leds;
}
function ledPending(): number {
  if (!cfg.leds) return 0;
  const key = (l: LedT) => `${l.x},${l.y}:${l.dirs}:${l.fn}${l.overlays}:${l.color}`;
  return cfg.leds.filter((l) => {
    const c = cfg.data!.extra?.leds.find((x) => x.index === l.index);
    return !c || key(c) !== key(l);
  }).length;
}
function ledUsed(l: LedT): boolean {
  return !(l.x === 0 && l.y === 0 && !l.dirs && l.fn === 'C' && !l.overlays && l.color === 0);
}
function ledColorCss(i: number): string {
  const c = cfg.data!.extra?.colors.find((x) => x.index === i);
  if (!c) return '#444';
  const white = c.s / 255;
  return `hsl(${c.h}, ${(100 - white * 100).toFixed(0)}%, ${((c.v / 255) * (50 + 50 * white)).toFixed(0)}%)`;
}
function ledCard(): string {
  const leds = ledsNow();
  if (!leds.length) return '<div class="card"><h3>LED layout</h3><p class="muted">This firmware has no LED strip support built in.</p></div>';
  const L = cfg.layout!;
  const used = leds.filter(ledUsed);
  const at = new Map(used.map((l) => [`${l.x},${l.y}`, l]));
  const grid = Array.from({ length: 16 }, (_, y) => `<div class="led-row">${Array.from({ length: 16 }, (_, x) => {
    const l = at.get(`${x},${y}`);
    return `<span class="led-cell${l ? ' on' : ''}${l && l.index === cfg.ledSel ? ' sel' : ''}" data-ledxy="${x},${y}" ${l ? `style="background:${ledColorCss(l.color)}"` : ''}>${l ? l.index + 1 : ''}</span>`;
  }).join('')}</div>`).join('');
  const rows = used.map((l) => `<tr class="${l.index === cfg.ledSel ? 'sel' : ''}"><td><label><input type="radio" name="ledsel" data-ledsel="${l.index}" ${l.index === cfg.ledSel ? 'checked' : ''}> #${l.index + 1}</label></td>
    <td>${l.x},${l.y}</td>
    <td><select data-ledfn="${l.index}">${L.ledFunctions.map((f) => `<option value="${f.code}" ${f.code === l.fn ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}</select></td>
    <td>${L.ledOverlays.map((o) => `<label class="chk small-text"><input type="checkbox" data-ledov="${l.index}" value="${o.code}" ${l.overlays.includes(o.code) ? 'checked' : ''}>${esc(o.label)}</label>`).join(' ')}</td>
    <td>${['N', 'E', 'S', 'W', 'U', 'D'].map((d) => `<label class="chk small-text"><input type="checkbox" data-leddir="${l.index}" value="${d}" ${l.dirs.includes(d) ? 'checked' : ''}>${d}</label>`).join('')}</td>
    <td><select data-ledcol="${l.index}">${Array.from({ length: 16 }, (_, i) => `<option value="${i}" ${i === l.color ? 'selected' : ''}>${i}</option>`).join('')}</select> <span class="swatch" style="background:${ledColorCss(l.color)}"></span></td></tr>`).join('');
  return `<div class="card"><h3>LED layout</h3>
    <p class="muted small-text">Like Configurator's LED grid. LEDs are numbered in wire order. Add an LED, then click a grid square to move the selected LED there.</p>
    <div class="led-wrap"><div class="led-grid">${grid}</div>
    <div><div class="row"><button id="led-add" ${used.length >= leds.length ? 'disabled' : ''}>Add LED</button><button id="led-remove" ${used.length ? '' : 'disabled'}>Remove last LED</button></div>
    ${used.length ? `<table class="kv small-text led-table"><tr><th>LED</th><th>x,y</th><th>Function</th><th>Overlays</th><th>Facing</th><th>Color</th></tr>${rows}</table>` : '<p class="muted">No LEDs set up.</p>'}</div></div></div>`;
}

// ---- Adjustments ----
async function adjustmentsTab(): Promise<string> {
  if (state.mode !== 'betaflight') return notConnected('Adjustments');
  await cfgLoad();
  if (!cfg.adj) cfg.adj = (cfg.data!.extra?.adj ?? []).map((a) => ({ ...a }));
  const F = cfg.layout!.adjFunctions;
  const active = (a: AdjRangeT) => a.fn !== 0 && a.end > a.start;
  const shown = cfg.adj.filter((a, i) => active(a) || active(cfg.data!.extra!.adj[i] ?? a) || a.end > a.start);
  const pending = adjPending();
  const auxSel = (attr: string, v: number) => `<select ${attr}>${AUX_NAMES.map((n, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const rows = shown.map((a) => {
    const c = cfg.data!.extra!.adj.find((x) => x.index === a.index);
    const ch = c && JSON.stringify(c) !== JSON.stringify(a) ? ' class="changed"' : '';
    return `<tr${ch}><td>#${a.index + 1}</td>
      <td>When ${auxSel(`data-adj="${a.index}" data-k="rangeChannel"`, a.rangeChannel)} is between
        <input type="number" class="num" step="25" min="900" max="2100" value="${a.start}" data-adj="${a.index}" data-k="start"> and
        <input type="number" class="num" step="25" min="900" max="2100" value="${a.end}" data-adj="${a.index}" data-k="end"></td>
      <td>change <select data-adj="${a.index}" data-k="fn">${F.map((n, i) => `<option value="${i}" ${i === a.fn ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></td>
      <td>using ${auxSel(`data-adj="${a.index}" data-k="adjustChannel"`, a.adjustChannel)}</td>
      <td><button class="small" data-adjoff="${a.index}">Remove</button></td></tr>`;
  }).join('');
  return `<h2>Adjustments</h2><div class="problem info">Adjustments let a switch or knob on your radio change a setting while flying, like Configurator's Adjustments tab. Example: "when AUX4 is high, change Pitch & Roll P using AUX5". Most pilots don't need any.</div>
    <div class="card"><h3>Adjustment ranges</h3>${rows ? `<table class="kv adj-table">${rows}</table>` : '<p class="muted">None set up.</p>'}
    <div class="row"><button id="adj-add" ${cfg.adj.some((a) => !(a.end > a.start)) ? '' : 'disabled'}>Add adjustment</button></div>
    ${lockedAuxText() ? `<p class="muted small-text">Locked in your My quad profile: ${esc(lockedAuxText())}. Avoid using those here.</p>` : ''}</div>
    ${saveBar(pending, 'adj-apply')}`;
}
function adjPending(): number {
  if (!cfg.adj) return 0;
  return cfg.adj.filter((a) => JSON.stringify(a) !== JSON.stringify(cfg.data!.extra?.adj.find((x) => x.index === a.index))).length;
}

// ---- Motor test ----
const mt: { active: boolean; propsOff: boolean; values: number[]; master: number; max: number; limit: number; timer?: ReturnType<typeof setInterval>; msg?: { kind: 'ok' | 'warn' | 'stop'; text: string } } = {
  active: false, propsOff: false, values: [1000, 1000, 1000, 1000], master: 1000, max: 1350, limit: 35,
};

async function stopMotorTest(msg?: string) {
  if (mt.timer) clearInterval(mt.timer);
  mt.timer = undefined;
  const was = mt.active;
  mt.active = false;
  mt.values = [1000, 1000, 1000, 1000];
  mt.master = 1000;
  mt.propsOff = false;
  if (was) {
    await window.omni.motorStop().catch(() => undefined);
    if (msg) mt.msg = { kind: 'warn', text: msg };
  }
}

function motorTestCard(): string {
  if (!liveOn) return `<div class="card"><h3>Motor test</h3><p class="muted">Start the live view above first.</p>${mt.msg ? `<div class="problem ${mt.msg.kind === 'ok' ? 'info' : mt.msg.kind}">${esc(mt.msg.text)}</div>` : ''}</div>`;
  const pct = (v: number) => Math.round((v - 1000) / 10);
  const slider = (i: number) => `<div class="mt-col"><div class="small-text">Motor ${i + 1}</div>
    <input type="range" class="mt-slider" orient="vertical" min="1000" max="${mt.max}" step="5" value="${mt.values[i]}" data-mt="${i}" ${mt.active ? '' : 'disabled'}>
    <div class="small-text"><span id="mt-val-${i}">${pct(mt.values[i])}%</span></div><div class="muted small-text">out <span id="mt-out-${i}">-</span></div></div>`;
  return `<div class="card"><h3>Motor test</h3>
    <div class="problem stop"><b>Props off.</b> Motors will spin. Keep fingers, cables and loose things clear.</div>
    <div class="row"><label class="chk"><input type="checkbox" id="mt-props" ${mt.propsOff ? 'checked' : ''} ${mt.active ? 'disabled' : ''}> Props are off</label>
    <label>Speed limit <select id="mt-limit" ${mt.active ? 'disabled' : ''}>${[35, 50, 75, 100].map((p) => `<option value="${p}" ${p === mt.limit ? 'selected' : ''}>${p} %${p === 35 ? ' (enough to check order and direction)' : ''}</option>`).join('')}</select></label>
    ${mt.active ? '<button id="mt-stop" class="danger">STOP ALL MOTORS</button>' : `<button id="mt-start" ${mt.propsOff ? '' : 'disabled'}>Start motor test</button>`}</div>
    <div class="mt-wrap"><div class="mt-diagram">${quadSvg()}</div>
    <div class="mt-sliders">${[0, 1, 2, 3].map(slider).join('')}
    <div class="mt-col master"><div class="small-text"><b>All</b></div><input type="range" class="mt-slider" orient="vertical" min="1000" max="${mt.max}" step="5" value="${mt.master}" id="mt-master" ${mt.active ? '' : 'disabled'}><div class="small-text" id="mt-master-val">${pct(mt.master)}%</div></div></div></div>
    <p class="muted small-text">Capped at ${pct(mt.max)} % throttle. Motors stop as soon as you press Stop, leave this tab, switch windows or unplug. Motor numbers are Betaflight's (top view, front up): 1 rear right, 2 front right, 3 rear left, 4 front left.</p>
    ${mt.msg ? `<div class="problem ${mt.msg.kind === 'ok' ? 'info' : mt.msg.kind}">${esc(mt.msg.text)}</div>` : ''}</div>`;
}

// ---- Motor order wizard (like Configurator's): spin each motor, click where it is, then check direction ----
const CORNER_NAMES = ['Rear right', 'Front right', 'Rear left', 'Front left'];
const WZ_SPIN = 1100;
const wz: { step: 'idle' | 'order' | 'result' | 'dir' | 'dirdone'; i: number; seen: number[]; wrong: number[]; msg?: { kind: 'ok' | 'warn' | 'stop'; text: string } } = { step: 'idle', i: 0, seen: [], wrong: [] };

function wizardSpin(motor: number | undefined) {
  mt.values = [1000, 1000, 1000, 1000].map((v, k) => (k === motor ? WZ_SPIN : v));
  sendMotors();
}
async function wizardStart(next: 'order' | 'dir') {
  if (!mt.propsOff) {
    wz.msg = { kind: 'stop', text: 'Tick "Props are off" in the motor test above first.' };
    return;
  }
  if (!mt.active) {
    const r = await window.omni.motorStart(true, 35);
    if (!r.ok) {
      wz.msg = { kind: 'stop', text: r.problems.join(' ') };
      return;
    }
    mt.active = true;
    mt.max = r.max ?? 1350;
    if (mt.timer) clearInterval(mt.timer);
    mt.timer = setInterval(sendMotors, 150);
  }
  Object.assign(wz, { step: next, i: 0, seen: [], wrong: [], msg: undefined });
  wizardSpin(0);
}
function cornerSvg(clickable: boolean, spinning?: number): string {
  const spot = [[160, 160], [160, 40], [40, 160], [40, 40]];
  return `<svg viewBox="0 0 200 200" width="240" height="240" class="wz-quad">
    <line x1="40" y1="40" x2="160" y2="160" class="arm"/><line x1="160" y1="40" x2="40" y2="160" class="arm"/>
    ${spot.map(([x, y], c) => `<g ${clickable ? `data-corner="${c}" class="wz-corner"` : ''}><circle cx="${x}" cy="${y}" r="34" class="prop${spinning === c ? ' spin' : ''}"/><text x="${x}" y="${y + 6}" text-anchor="middle" class="propn">${wz.seen.includes(c) && wz.step === 'order' ? '✓' : clickable ? '?' : c + 1}</text></g>`).join('')}
    <rect x="78" y="72" width="44" height="56" rx="6" class="body"/><path d="M100 50 L112 74 L88 74 Z" class="nose"/></svg>`;
}
function motorWizardCard(): string {
  if (state.mode !== 'betaflight' || !cfg.data) return '';
  const order = cfg.edits.motor_output_reordering ?? cfg.data.values.motor_output_reordering ?? '';
  const locked = cfg.meta.motor_output_reordering?.locked || !!myQuad?.protectedSettings.includes('motor_output_reordering');
  const propsOut = (cfg.data.values.yaw_motors_reversed ?? 'OFF').toUpperCase() === 'ON';
  const msg = wz.msg ? `<div class="problem ${wz.msg.kind === 'ok' ? 'info' : wz.msg.kind}">${esc(wz.msg.text)}</div>` : '';
  if ((wz.step === 'order' || wz.step === 'dir') && !mt.active) Object.assign(wz, { step: 'idle', i: 0, seen: [], wrong: [], msg: { kind: 'warn', text: 'Wizard stopped because the motor test stopped. Start it again when ready.' } });
  let body = '';
  if (wz.step === 'idle') {
    body = `<p>Finds which motor is which, like Configurator's motor reorder wizard. Each motor spins slowly in turn and you click where it is. Then it can check each motor spins the right way.</p>
      <p class="muted small-text">Motor order now: <code>${esc(order || 'default')}</code>. Props off, battery in, live view on (above).</p>
      ${locked ? `<div class="problem">Motor order is locked in your My quad profile. ${unlockBtn('set:motor_output_reordering')}</div>` : ''}
      <div class="row"><button id="wz-order" ${locked || !liveOn ? 'disabled' : ''}>Find motor order</button>
      <button id="wz-dir" ${!liveOn ? 'disabled' : ''}>Check spin direction</button></div>`;
  } else if (wz.step === 'order') {
    body = `<p><b>Motor ${wz.i + 1} of 4 is spinning.</b> Click the corner that's spinning (top view, front up).</p>
      <div class="wz-wrap">${cornerSvg(true)}</div>
      <div class="row"><button id="wz-cancel" class="danger">Stop</button></div>`;
  } else if (wz.step === 'result') {
    const same = wz.seen.every((c, i) => c === i);
    body = same
      ? `<div class="ok">Motor order is already right. Nothing to change.</div><div class="row"><button id="wz-done">Done</button><button id="wz-dir">Check spin direction</button></div>`
      : `<p>You saw: ${wz.seen.map((c, i) => `motor ${i + 1} at ${CORNER_NAMES[c].toLowerCase()}`).join(', ')}.</p>
        <p>The app will set <code>motor_output_reordering</code> so motor 1 is rear right, 2 front right, 3 rear left and 4 front left. A full backup is taken first. Then <b>Save</b> (the FC reboots) and run <b>Check spin direction</b>.</p>
        <div class="row"><button id="wz-apply" class="primary">Apply new order</button><button id="wz-done">Cancel</button></div>`;
  } else if (wz.step === 'dir') {
    const want = (c: number) => ((c === 0 || c === 3) !== propsOut ? 'clockwise ↻' : 'counter-clockwise ↺');
    body = `<p><b>${CORNER_NAMES[wz.i]} motor is spinning.</b> Seen from above it should turn <b>${want(wz.i)}</b> (${propsOut ? 'props out' : 'props in'}, from <code>yaw_motors_reversed</code>).</p>
      <div class="wz-wrap">${cornerSvg(false, wz.i)}</div>
      <div class="row"><button id="wz-right">Spins the right way</button><button id="wz-wrong">Spins the wrong way</button><button id="wz-cancel" class="danger">Stop</button></div>
      <p class="muted small-text">Tip: hold a strip of paper or tape gently against the bell, or watch the bell's markings.</p>`;
  } else {
    body = wz.wrong.length
      ? `<div class="problem">Wrong way: ${wz.wrong.map((c) => CORNER_NAMES[c].toLowerCase()).join(', ')}. Reverse ${wz.wrong.length === 1 ? 'that motor' : 'those motors'} on the <a href="#" data-go="esc">ESC</a> tab (Motor direction, per ESC), or swap two of its three motor wires. ${wz.wrong.length === 4 ? 'All four wrong usually means props-out: set yaw_motors_reversed ON on the Motors settings instead.' : ''}</div>`
      : '<div class="ok">All four motors spin the right way.</div>';
    body += '<div class="row"><button id="wz-done">Done</button></div>';
  }
  return `<div class="card"><h3>Motor order and direction wizard</h3>${body}${msg}</div>`;
}
function wireMotorWizard() {
  const go = async (next: 'order' | 'dir') => {
    if (!confirm(`${next === 'order' ? 'Find motor order' : 'Check spin direction'}?\n\nProps OFF. Each motor spins slowly (10 %) in turn.`)) return;
    await wizardStart(next);
    render();
  };
  document.getElementById('wz-order')?.addEventListener('click', () => void go('order'));
  document.getElementById('wz-dir')?.addEventListener('click', () => void go('dir'));
  document.querySelectorAll<SVGGElement>('[data-corner]').forEach((g) => g.addEventListener('click', () => {
    const c = Number(g.dataset.corner);
    if (wz.step !== 'order') return;
    if (wz.seen.includes(c)) {
      wz.msg = { kind: 'warn', text: `${CORNER_NAMES[c]} was already picked for another motor. Pick the corner that's spinning now.` };
      render();
      return;
    }
    wz.seen.push(c);
    wz.msg = undefined;
    wz.i++;
    if (wz.i < 4) wizardSpin(wz.i);
    else {
      wizardSpin(undefined);
      void stopMotorTest();
      wz.step = 'result';
    }
    render();
  }));
  const dirNext = (ok: boolean) => {
    if (!ok) wz.wrong.push(wz.i);
    wz.i++;
    if (wz.i < 4) wizardSpin(wz.i);
    else {
      wizardSpin(undefined);
      void stopMotorTest();
      wz.step = 'dirdone';
    }
    render();
  };
  document.getElementById('wz-right')?.addEventListener('click', () => dirNext(true));
  document.getElementById('wz-wrong')?.addEventListener('click', () => dirNext(false));
  document.getElementById('wz-cancel')?.addEventListener('click', async () => {
    await stopMotorTest('Wizard stopped.');
    Object.assign(wz, { step: 'idle', i: 0, seen: [], wrong: [] });
    render();
  });
  document.getElementById('wz-done')?.addEventListener('click', () => {
    Object.assign(wz, { step: 'idle', i: 0, seen: [], wrong: [], msg: undefined });
    render();
  });
  document.getElementById('wz-apply')?.addEventListener('click', async () => {
    const r = await window.omni.motorApplyOrder(wz.seen);
    if (r.errors.length) wz.msg = { kind: 'stop', text: r.errors.join(' ') };
    else {
      wz.msg = { kind: 'ok', text: r.same ? 'Motor order was already right.' : `Motor order set to ${r.value} (backup: ${r.backup}). Press Save (the FC reboots), then run Check spin direction.` };
      wz.step = 'idle';
      state = r.state;
      cfg.data = undefined;
    }
    render();
  });
}

function sendMotors() {
  if (!mt.active) return;
  window.omni.motorSet(mt.values).catch((e) => {
    void stopMotorTest(`Motor test stopped: ${String((e as Error)?.message ?? e)}`);
    render();
  });
}

window.addEventListener('blur', () => {
  if (mt.active) {
    void stopMotorTest('Motor test stopped: the app window lost focus.');
    render();
  }
});

function wireExtraTabs() {
  // Sensors
  document.getElementById('g-gyro-scale')?.addEventListener('change', (e) => (sens.scaleGyro = Number((e.target as HTMLSelectElement).value)));
  document.getElementById('g-acc-scale')?.addEventListener('change', (e) => (sens.scaleAcc = Number((e.target as HTMLSelectElement).value)));
  // Setup model
  document.getElementById('att-reset')?.addEventListener('click', () => (yawOffset = attNow?.yaw ?? 0));
  document.getElementById('acc-cal')?.addEventListener('click', async (ev) => {
    if (!confirm('Calibrate the accelerometer?\n\nPut the quad on a flat, level surface (battery in, props off) and don\'t touch it for 3 seconds.')) return;
    const b = ev.target as HTMLButtonElement;
    b.disabled = true;
    b.textContent = 'Calibrating… hold still';
    try {
      await window.omni.calibrateAcc();
      accCalMsg = { kind: 'ok', text: 'Accelerometer calibrated. The FC saved it.' };
    } catch (e) {
      accCalMsg = { kind: 'stop', text: String((e as Error)?.message ?? e) };
    }
    render();
  });
  // VTX
  document.getElementById('vp-pilots')?.addEventListener('change', (e) => { vplan.pilots = Number((e.target as HTMLSelectElement).value); render(); });
  document.getElementById('vp-taken')?.addEventListener('change', (e) => { vplan.taken = (e.target as HTMLInputElement).value; render(); });
  document.getElementById('vp-ism')?.addEventListener('change', (e) => { vplan.ism = (e.target as HTMLInputElement).checked; render(); });
  document.querySelectorAll<HTMLButtonElement>('[data-vtxpick]').forEach((b) =>
    b.addEventListener('click', () => {
      const [band, ch] = b.dataset.vtxpick!.split(',');
      cfg.edits.vtx_band = band;
      cfg.edits.vtx_channel = ch;
      render();
    }),
  );
  document.getElementById('vtx-info')?.addEventListener('click', async () => {
    cfg.vtxInfo = await window.omni.vtxInfo().catch((e) => String((e as Error)?.message ?? e));
    render();
  });
  // LED strip
  const led = (i: number) => cfg.leds!.find((l) => l.index === i)!;
  document.querySelectorAll<HTMLInputElement>('[data-ledsel]').forEach((el) => el.addEventListener('change', () => { cfg.ledSel = Number(el.dataset.ledsel); render(); }));
  document.querySelectorAll<HTMLElement>('[data-ledxy]').forEach((el) => el.addEventListener('click', () => {
    const [x, y] = el.dataset.ledxy!.split(',').map(Number);
    const here = cfg.leds?.find((l) => ledUsed(l) && l.x === x && l.y === y);
    if (here) cfg.ledSel = here.index;
    else if (cfg.ledSel !== undefined) Object.assign(led(cfg.ledSel), { x, y });
    render();
  }));
  document.querySelectorAll<HTMLSelectElement>('[data-ledfn]').forEach((el) => el.addEventListener('change', () => { led(Number(el.dataset.ledfn)).fn = el.value; render(); }));
  document.querySelectorAll<HTMLSelectElement>('[data-ledcol]').forEach((el) => el.addEventListener('change', () => { led(Number(el.dataset.ledcol)).color = Number(el.value); render(); }));
  const toggle = (attr: 'ledov' | 'leddir', key: 'overlays' | 'dirs') => document.querySelectorAll<HTMLInputElement>(`[data-${attr}]`).forEach((el) => el.addEventListener('change', () => {
    const l = led(Number(el.dataset[attr]));
    l[key] = el.checked ? l[key] + el.value : l[key].replace(el.value, '');
    render();
  }));
  toggle('ledov', 'overlays');
  toggle('leddir', 'dirs');
  document.getElementById('led-add')?.addEventListener('click', () => {
    const leds = ledsNow();
    const next = leds.find((l) => !ledUsed(l));
    if (!next) return;
    const taken = new Set(leds.filter(ledUsed).map((l) => `${l.x},${l.y}`));
    let spot = 0;
    while (spot < 256 && taken.has(`${spot % 16},${Math.floor(spot / 16)}`)) spot++;
    Object.assign(next, { x: spot % 16, y: Math.floor(spot / 16), fn: 'C', color: 1, dirs: '', overlays: '' });
    if (next.x === 0 && next.y === 0) next.dirs = 'N'; // 0,0 with nothing set means "unused" to Betaflight
    cfg.ledSel = next.index;
    render();
  });
  document.getElementById('led-remove')?.addEventListener('click', () => {
    const used = ledsNow().filter(ledUsed);
    const last = used[used.length - 1];
    if (last) Object.assign(last, { x: 0, y: 0, dirs: '', fn: 'C', overlays: '', color: 0 });
    render();
  });
  // Beeper, resources, OSD bitmasks and timers
  document.querySelectorAll<HTMLInputElement>('[data-beep]').forEach((el) => el.addEventListener('change', () => {
    const cmd = el.dataset.beep as 'beeper' | 'beacon';
    cfg.beep ??= { beeper: {}, beacon: {} };
    const was = (cmd === 'beeper' ? cfg.data!.extra!.beepers : cfg.data!.extra!.beacons).find((b) => b.name === el.value)?.on;
    if (el.checked === was) delete cfg.beep[cmd][el.value];
    else cfg.beep[cmd][el.value] = el.checked;
    cfg.msg = undefined;
    render();
  }));
  document.querySelectorAll<HTMLInputElement>('[data-bit]').forEach((el) => el.addEventListener('change', () => {
    const n = el.dataset.bit!;
    const m = Number(cfg.edits[n] ?? cfg.data!.values[n] ?? 0) >>> 0;
    const bit = 1 << Number(el.value);
    cfg.edits[n] = String((el.checked ? m | bit : m & ~bit) >>> 0);
    cfg.msg = undefined;
    render();
  }));
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-tim]').forEach((el) => el.addEventListener('change', () => {
    const n = el.dataset.tim!;
    const raw = Number(cfg.edits[n] ?? cfg.data!.values[n] ?? 0);
    const t: Record<string, number> = { source: raw & 0x0f, precision: (raw >> 4) & 0x0f, alarm: (raw >> 8) & 0xff };
    t[el.dataset.k!] = Math.max(0, Math.min(el.dataset.k === 'alarm' ? 255 : 15, Math.round(Number(el.value) || 0)));
    cfg.edits[n] = String((t.source & 0x0f) | ((t.precision & 0x0f) << 4) | ((t.alarm & 0xff) << 8));
    cfg.msg = undefined;
    render();
  }));
  document.querySelectorAll<HTMLInputElement>('[data-res]').forEach((el) => el.addEventListener('change', () => {
    (cfg.res ??= {})[el.dataset.res!] = el.value.trim().toUpperCase();
    render();
  }));
  document.getElementById('res-undo')?.addEventListener('click', () => { cfg.res = undefined; render(); });
  document.getElementById('res-apply')?.addEventListener('click', async () => {
    const rs = cfg.data!.extra!.resources;
    const edits = Object.entries(cfg.res ?? {}).map(([k, pin]) => { const [fn, i] = k.split(' '); return { fn, index: Number(i), pin }; }).filter((e) => rs.find((r) => r.fn === e.fn && r.index === e.index)?.pin !== e.pin);
    if (!confirm(`Change ${edits.length} pin${edits.length === 1 ? '' : 's'}?\n\n${edits.map((e) => `${e.fn} ${e.index} -> ${e.pin}`).join('\n')}\n\nA full backup is taken first. Props off. Check everything works before you Save.`)) return;
    const r = await window.omni.applyResources(edits);
    if (!r.errors.length) cfg.res = undefined;
    await afterApply(r);
  });
  // VTX switch rules and power levels
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-vtxr]').forEach((el) => el.addEventListener('change', () => {
    const r = vtxRangesNow().find((x) => x.index === Number(el.dataset.vtxr))!;
    (r as unknown as Record<string, number>)[el.dataset.k!] = Number(el.value);
    cfg.msg = undefined;
    render();
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-vtxroff]').forEach((el) => el.addEventListener('click', () => {
    const r = vtxRangesNow().find((x) => x.index === Number(el.dataset.vtxroff))!;
    Object.assign(r, { auxChannel: 0, band: 0, channel: 0, power: 0, start: 900, end: 900 });
    render();
  }));
  document.getElementById('vtxr-add')?.addEventListener('click', () => {
    const r = vtxRangesNow().find((x) => !(x.end > x.start));
    let ch = 1;
    while (lockedAux(ch) && ch < 11) ch++;
    if (r) Object.assign(r, { auxChannel: ch, band: 0, channel: 0, power: 1, start: 900, end: 1300 });
    render();
  });
  const vtxPowNow = () => {
    const t = cfg.data!.extra!.vtxTable;
    return (cfg.vtxPow ??= { values: [...t.powerValues], labels: [...t.powerLabels] });
  };
  document.querySelectorAll<HTMLInputElement>('[data-vtxpow]').forEach((el) => el.addEventListener('change', () => {
    const p = vtxPowNow();
    const i = Number(el.dataset.vtxpow);
    if (el.dataset.k === 'labels') p.labels[i] = el.value.trim();
    else p.values[i] = Number(el.value);
    cfg.msg = undefined;
    render();
  }));
  document.getElementById('vtxpow-add')?.addEventListener('click', () => {
    const p = vtxPowNow();
    p.values.push(p.values[p.values.length - 1] ?? 25);
    p.labels.push('?');
    render();
  });
  document.getElementById('vtxpow-remove')?.addEventListener('click', () => {
    const p = vtxPowNow();
    p.values.pop();
    p.labels.pop();
    render();
  });
  // Adjustments
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-adj]').forEach((el) => el.addEventListener('change', () => {
    const a = cfg.adj!.find((x) => x.index === Number(el.dataset.adj))!;
    (a as unknown as Record<string, number>)[el.dataset.k!] = Number(el.value);
    cfg.msg = undefined;
    render();
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-adjoff]').forEach((el) => el.addEventListener('click', () => {
    const a = cfg.adj!.find((x) => x.index === Number(el.dataset.adjoff))!;
    Object.assign(a, { fn: 0, start: 900, end: 900, rangeChannel: 0, adjustChannel: 0 });
    render();
  }));
  document.getElementById('adj-add')?.addEventListener('click', () => {
    const a = cfg.adj!.find((x) => !(x.end > x.start));
    if (a) Object.assign(a, { rangeChannel: 3, start: 1700, end: 2100, fn: 6, adjustChannel: 4 });
    render();
  });
  document.getElementById('adj-apply')?.addEventListener('click', async () => {
    const changed = cfg.adj!.filter((a) => JSON.stringify(a) !== JSON.stringify(cfg.data!.extra?.adj.find((x) => x.index === a.index)));
    if (!confirm(`Apply ${changed.length} adjustment change${changed.length === 1 ? '' : 's'}? These let a switch change settings in flight.`)) return;
    const r = await window.omni.applyAdjustments(changed);
    if (!r.errors.length) cfg.adj = undefined;
    await afterApply(r);
  });
  // Motor test
  document.getElementById('mt-limit')?.addEventListener('change', (e) => { mt.limit = Number((e.target as HTMLSelectElement).value) || 35; render(); });
  document.getElementById('mt-props')?.addEventListener('change', (e) => { mt.propsOff = (e.target as HTMLInputElement).checked; mt.msg = undefined; render(); });
  document.getElementById('mt-start')?.addEventListener('click', async () => {
    if (!mt.propsOff) return;
    if (!confirm('Start the motor test?\n\nProps OFF. Motors will spin when you move a slider.')) return;
    if (mt.limit > 35 && !confirm(`Speed limit ${mt.limit} %?\n\nAbove 35 % motors get loud and hot quickly, and the quad can move if anything touches a motor. Hold or strap the quad down, keep it short, and keep props off.`)) return;
    try {
      const r = await window.omni.motorStart(true, mt.limit);
      if (!r.ok) {
        mt.msg = { kind: 'stop', text: r.problems.join(' ') };
      } else {
        mt.active = true;
        mt.max = r.max ?? 1350;
        mt.msg = { kind: 'ok', text: `Motor test on. Battery ${r.battery.voltage.toFixed(2)} V.` };
        if (mt.timer) clearInterval(mt.timer);
        mt.timer = setInterval(sendMotors, 150);
      }
    } catch (e) {
      mt.msg = { kind: 'stop', text: String((e as Error)?.message ?? e) };
    }
    render();
  });
  document.getElementById('mt-stop')?.addEventListener('click', async () => {
    await stopMotorTest();
    mt.msg = { kind: 'ok', text: 'Motors stopped.' };
    render();
  });
  const pct = (v: number) => `${Math.round((v - 1000) / 10)}%`;
  document.querySelectorAll<HTMLInputElement>('input[data-mt]').forEach((el) => el.addEventListener('input', () => {
    const i = Number(el.dataset.mt);
    mt.values[i] = Number(el.value);
    const t = document.getElementById(`mt-val-${i}`);
    if (t) t.textContent = pct(mt.values[i]);
    sendMotors();
  }));
  document.getElementById('mt-master')?.addEventListener('input', (e) => {
    mt.master = Number((e.target as HTMLInputElement).value);
    mt.values = mt.values.map(() => mt.master);
    document.querySelectorAll<HTMLInputElement>('input[data-mt]').forEach((el, i) => {
      el.value = String(mt.master);
      const t = document.getElementById(`mt-val-${i}`);
      if (t) t.textContent = pct(mt.master);
    });
    const mv = document.getElementById('mt-master-val');
    if (mv) mv.textContent = pct(mt.master);
    sendMotors();
  });
}

// ---------------- PID Tuning (mirrors Configurator: PID / Rateprofile / Filter settings) ----------------

const tune: { layout?: TuneLayout; values?: Record<string, string>; activeProfile?: number; edits: Record<string, string>; sub: 'pid' | 'rates' | 'filters'; msg?: { kind: 'ok' | 'stop'; text: string }; port?: string } = { edits: {}, sub: 'pid' };

function tuneDisabled(name: string): string | undefined {
  const m = tune.layout!.meta[name];
  if (m?.locked) return 'Locked by your rules';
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
  const lock = m.locked ? ` 🔒${unlockBtn(`set:${name}`)}` : '';
  if (m.options) {
    return `<select class="tune${changed}" data-tune="${esc(name)}" title="${title}" ${dis ? 'disabled' : ''}>${m.options.map((o) => `<option ${o === val.toUpperCase() ? 'selected' : ''}>${o}</option>`).join('')}</select>${lock}`;
  }
  if (name === 'rpm_filter_weights') return `<input type="text" class="tune${changed}" style="width:110px" data-tune="${esc(name)}" value="${esc(val)}" title="${title}" placeholder="100,100,100" ${dis ? 'disabled' : ''}>${lock}`;
  return `<input type="number" class="tune num${changed}" data-tune="${esc(name)}" value="${esc(val)}" ${m.min !== undefined ? `min="${m.min}" max="${m.max}"` : ''} title="${title}" ${dis ? 'disabled' : ''}>${lock}`;
}

// ---- Prop blades -> RPM filter weights (Filter Settings) ----
interface PropFilterR { prop?: string; fromParts?: number; suggestion: { blades: number; values: Record<string, string>; why: string[] } }
const propF: { data?: PropFilterR; blades?: number; loading?: boolean } = {};
function propFilterCard(): string {
  if (!propF.data) {
    if (!propF.loading) {
      propF.loading = true;
      void window.omni.propFilter(propF.blades).then((d) => {
        propF.data = d;
        propF.blades ??= d.suggestion.blades;
        if (activeTab === 'pid') render();
      }).catch(() => undefined).finally(() => (propF.loading = false));
    }
    return '';
  }
  const d = propF.data;
  const s = d.suggestion;
  const cur = { h: tune.edits.rpm_filter_harmonics ?? tune.values?.rpm_filter_harmonics, w: (tune.edits.rpm_filter_weights ?? tune.values?.rpm_filter_weights ?? '').replace(/\s/g, '') };
  const onFc = tune.values?.rpm_filter_harmonics === s.values.rpm_filter_harmonics && (tune.values?.rpm_filter_weights ?? '').replace(/\s/g, '') === s.values.rpm_filter_weights;
  const already = cur.h === s.values.rpm_filter_harmonics && cur.w === s.values.rpm_filter_weights;
  const opt = (b: number, label: string) => `<option value="${b}" ${b === s.blades ? 'selected' : ''}>${label}</option>`;
  return `<div class="card"><h3>Props and the RPM filter</h3>
    <p>Prop blades: <select id="prop-blades">${opt(2, '2 blades')}${opt(3, '3 blades (tri-blade)')}${opt(4, '4 or more blades')}</select>
    <span class="muted small-text">${d.prop ? `Your props in Build &amp; Parts: ${esc(d.prop)}${d.fromParts ? ` (${d.fromParts} blades)` : ''}.` : 'No props in Build &amp; Parts yet.'}</span></p>
    <p>Suggested: <code>rpm_filter_harmonics = ${esc(s.values.rpm_filter_harmonics)}</code>, <code>rpm_filter_weights = ${esc(s.values.rpm_filter_weights)}</code>
      <span class="muted small-text">(now: ${esc(cur.h ?? '?')} and ${esc(cur.w || '?')})</span></p>
    <ul class="small-text">${s.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    ${onFc ? '<div class="ok">Your quad is already set this way.</div>' : already ? '<div class="ok">Added as edits below. Press Apply to send them, fly a pack, then Save if you like it.</div>' : `<p><button id="prop-use" class="primary">Put this into the tabs</button> <span class="muted small-text">Shows as edits below. Nothing reaches the quad until you press Apply, and nothing is kept until you Save and confirm.</span></p>`}
    <p class="muted small-text">After changing it, fly a pack with blackbox on and compare the noise spectrum and motor temperatures with your last log.</p></div>`;
}


interface RatesViewR { label: string; type: string; values: Record<string, string>; axes: Array<{ axis: string; curve: number[]; centerDps: number; maxDps: number; halfDps: number; words: string }> }
interface RatesInfoR { current: RatesViewR; compare?: RatesViewR; compareNote?: string; asActual?: RatesViewR }
const RATE_KEYS = ['rates_type', 'quickrates_rc_expo', ...['roll', 'pitch', 'yaw'].flatMap((a) => [`${a}_rc_rate`, `${a}_srate`, `${a}_expo`, `${a}_rate_limit`])];
const rg: { compareId: string; sources?: Array<{ id: string; label: string }>; info?: RatesInfoR; key?: string; loading?: boolean } = { compareId: 'defaults' };

/** Rates graph like the Betaflight rates calculator: your curve, a curve to compare, and plain words. */
function rateSummary(): string {
  const v: Record<string, string> = { ...tune.values, ...tune.edits };
  const cur: Record<string, string> = {};
  for (const k of RATE_KEYS) if (v[k] !== undefined) cur[k] = v[k];
  const key = JSON.stringify([cur, rg.compareId]);
  if (rg.key !== key && !rg.loading) {
    rg.loading = true;
    const want = key;
    void Promise.all([rg.sources ? Promise.resolve(rg.sources) : window.omni.ratesSources(), window.omni.ratesInfo(cur, rg.compareId || undefined)])
      .then(([src, info]) => { rg.sources = src; rg.info = info; rg.key = want; if (activeTab === 'pid') render(); })
      .catch(() => { rg.key = want; })
      .finally(() => (rg.loading = false));
  }
  const info = rg.info;
  if (!info) return '<p class="muted small-text">Drawing your rates…</p>';
  const C_NOW = '#58a6ff', C_CMP = '#f0883e';
  const chart = (i: number) => {
    const a = info.current.axes[i];
    const b = info.compare?.axes[i];
    const top = Math.max(200, Math.ceil(Math.max(...a.curve, ...(b?.curve ?? [0])) / 200) * 200);
    const W = 280, H = 190, L = 38, B = 22, T = 18, R = 16;
    const pw = W - L - R, ph = H - T - B;
    const X = (k: number, n: number) => L + (k / (n - 1)) * pw;
    const Y = (d: number) => T + ph - (Math.min(d, top) / top) * ph;
    const path = (c: number[]) => c.map((d, k) => `${k ? 'L' : 'M'}${X(k, c.length).toFixed(1)},${Y(d).toFixed(1)}`).join('');
    let grid = '';
    for (let d = 0; d <= top; d += top > 1000 ? 400 : 200) grid += `<line x1="${L}" x2="${W - R}" y1="${Y(d)}" y2="${Y(d)}" class="rg-grid"/><text x="${L - 4}" y="${Y(d) + 4}" text-anchor="end">${d}</text>`;
    for (let p = 0; p <= 100; p += 25) grid += `<line x1="${X(p, 101)}" x2="${X(p, 101)}" y1="${T}" y2="${T + ph}" class="rg-grid"/><text x="${X(p, 101)}" y="${H - 6}" text-anchor="middle">${p}%</text>`;
    return `<svg class="rg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${a.axis} rate curve">
      <text x="${L}" y="12" class="rg-title">${a.axis[0].toUpperCase() + a.axis.slice(1)}</text>${grid}
      ${b ? `<path d="${path(b.curve)}" fill="none" stroke="${C_CMP}" stroke-width="2" stroke-dasharray="6 4"/>` : ''}
      <path d="${path(a.curve)}" fill="none" stroke="${C_NOW}" stroke-width="2.4"/></svg>`;
  };
  const row = (i: number) => {
    const a = info.current.axes[i];
    const b = info.compare?.axes[i];
    return `<tr><td>${a.axis[0].toUpperCase() + a.axis.slice(1)}</td><td>${a.centerDps}°/s</td><td>${a.halfDps}°/s</td><td><b>${a.maxDps}°/s</b> <span class="muted">(${esc(a.words)})</span></td>
      ${b ? `<td class="muted">${b.centerDps} / ${b.halfDps} / ${b.maxDps}°/s</td>` : ''}</tr>`;
  };
  const opts = (rg.sources ?? []).map((o) => `<option value="${esc(o.id)}" ${o.id === rg.compareId ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  const differs = !!info.compare && Object.entries(info.compare.values).some(([k, val]) => String(v[k] ?? '').toUpperCase() !== val.toUpperCase());
  return `<div class="rates-graph"><h4>Rates graph</h4>
    <p class="muted small-text">How fast the quad spins (degrees per second) as you move the stick from the centre (0%) to full stick (100%), worked out the same way Betaflight does. <span style="color:${C_NOW}">Solid = your quad now</span> (including edits you haven't applied)${info.compare ? `, <span style="color:${C_CMP}">dashed = ${esc(info.compare.label)}</span>` : ''}. Rates only matter in acro (and the acro part of Horizon). Angle mode uses angle_limit instead.</p>
    <div class="row"><label>Compare with <select id="rg-compare"><option value="" ${rg.compareId ? '' : 'selected'}>Nothing</option>${opts}</select></label>
      ${info.compare && differs ? `<button id="rg-use" class="small">Use these rates</button>` : ''}
      ${info.asActual ? `<button id="rg-actual" class="small">Convert to ACTUAL rates</button>` : ''}</div>
    ${info.compareNote ? `<div class="msg">${esc(info.compareNote)}</div>` : ''}
    <div class="rg-charts">${[0, 1, 2].map(chart).join('')}</div>
    <table class="list small-text"><tr class="muted"><td></td><td>Center</td><td>Half stick</td><td>Full stick</td>${info.compare ? `<td>${esc(info.compare.label)} (center / half / full)</td>` : ''}</tr>${[0, 1, 2].map(row).join('')}</table>
    <p class="muted small-text">Your rates type: ${esc(info.current.type)}.${info.asActual ? ` ACTUAL rates are easier to read (center, max and expo in plain numbers). "Convert" puts the closest ACTUAL rates into the tabs as edits: ${info.asActual.axes.map((x) => `${x.axis} ${x.centerDps}/${x.maxDps}`).join(', ')} deg/s.` : ''} Learning acro? A max rate of 500-670°/s with some expo (0.3-0.5) is a common, forgiving start; raise it as you get comfortable.</p></div>`;
}

interface WizardIn { propIn: number; cells: number; kv?: number; weightG?: number; aggressiveProps: boolean; style: 'cinematic' | 'freestyle' | 'racing'; feel: 'smooth' | 'stock' | 'sharp'; includeRates: boolean }
const wiz: { open: boolean; input?: WizardIn; result?: Array<{ name: string; value: string; why: string }> } = { open: false };

const feel: { goals?: Array<{ id: string; label: string; hint: string }>; goal?: string; result?: { suggestions: Array<{ name: string; value: string; why: string }>; notes: string[]; errors: string[] } } = {};

function feelCard(): string {
  const goals = feel.goals ?? [];
  const btns = goals.map((g) => `<button class="small ${feel.goal === g.id ? 'primary' : ''}" data-feel="${g.id}" title="${esc(g.hint)}">${esc(g.label)}</button>`).join(' ');
  let body = '';
  const r = feel.result;
  if (r) {
    const g = goals.find((x) => x.id === feel.goal);
    body += `<p class="muted small-text">${esc(g?.hint ?? '')}</p>`;
    if (r.errors.length) body += r.errors.map((e) => `<div class="msg err">${esc(e)}</div>`).join('');
    if (r.suggestions.length) {
      body += `<table class="list small-text"><tr class="muted"><td>Setting</td><td>Change</td></tr>${r.suggestions.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.why)}</td></tr>`).join('')}</table>
        <p><button id="feel-use" class="primary">Put this step into the tabs</button></p>`;
    }
    if (r.notes.length) body += `<ul class="small-text">${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
  }
  return `<div class="card feel"><div class="row"><b>Change the feel</b> <span class="muted small-text">One small, safe step from the tune in the profile shown above. Pick one, Apply, fly a pack, decide.</span></div>
    <p>${btns}</p>${body}</div>`;
}

function wizardCard(): string {
  if (!wiz.open) return `<div class="card wizard"><div class="row"><b>Starting tune wizard</b> <span class="muted small-text">A safe first tune from your build (prop size, weight, cells), for a new build or a fresh start. Your current tune came from logs, so keep it unless you want to start over.</span>
    <button id="wiz-open" class="small">Open wizard</button></div></div>`;
  const i = wiz.input!;
  const sel = (id: string, opts: Array<[string, string]>, v: string) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const form = `<table class="kv tunekv">
    <tr><td>Prop size (inches)</td><td><input id="wiz-prop" type="number" class="num" step="0.1" min="2" max="10" value="${i.propIn}"></td><td class="muted small-text">Filled in from your Build &amp; Parts list</td></tr>
    <tr><td>Battery cells</td><td><input id="wiz-cells" type="number" class="num" min="1" max="8" value="${i.cells}"></td><td class="muted small-text">${i.cells}S</td></tr>
    <tr><td>All-up weight with battery (g)</td><td><input id="wiz-weight" type="number" class="num" min="50" max="3000" value="${i.weightG ?? ''}" placeholder="?"></td><td class="muted small-text">${i.weightG ? 'Estimated from your parts. Weigh it for a better answer.' : 'Unknown: weigh the quad with a battery.'}</td></tr>
    <tr><td>Props</td><td>${sel('wiz-props', [['0', 'Normal'], ['1', 'Aggressive (tri-blade, high pitch)']], i.aggressiveProps ? '1' : '0')}</td><td></td></tr>
    <tr><td>Flying style</td><td>${sel('wiz-style', [['cinematic', 'Cinematic / smooth video'], ['freestyle', 'Freestyle'], ['racing', 'Racing']], i.style)}</td><td></td></tr>
    <tr><td>Feel</td><td>${sel('wiz-feel', [['smooth', 'Smoother than stock'], ['stock', 'Stock'], ['sharp', 'A bit sharper than stock']], i.feel)}</td><td></td></tr>
    <tr><td>Also suggest rates</td><td><input id="wiz-rates" type="checkbox" ${i.includeRates ? 'checked' : ''}></td><td class="muted small-text">Rates are personal: leave off to keep yours.</td></tr>
  </table><p><button id="wiz-go" class="primary">Suggest a starting tune</button> <button id="wiz-close">Close</button></p>`;
  let res = '';
  if (wiz.result) {
    const cur = { ...tune.values, ...tune.edits };
    const rows = wiz.result.map((x) => {
      const now = cur[x.name] ?? '';
      const same = String(now).toUpperCase() === x.value.toUpperCase();
      return `<tr${same ? ' class="muted"' : ''}><td>${esc(x.name)}</td><td>${esc(String(now))}</td><td><b>${esc(x.value)}</b></td><td class="small-text">${esc(x.why)}</td></tr>`;
    }).join('');
    const n = wiz.result.filter((x) => String(cur[x.name] ?? '').toUpperCase() !== x.value.toUpperCase()).length;
    res = `<h4>Suggested starting tune</h4><table class="list small-text"><tr class="muted"><td>Setting</td><td>Now</td><td>Suggested</td><td>Why</td></tr>${rows}</table>
      <p><button id="wiz-use" class="primary" ${n ? '' : 'disabled'}>Put ${n} change${n === 1 ? '' : 's'} into the tabs</button>
      <span class="muted small-text">They show up as edits (highlighted). Nothing is sent until you press Apply, and nothing is kept until you Save. Then fly one pack, check motor temps, and analyze the log.</span></p>`;
  }
  return `<div class="card wizard"><h3>Starting tune wizard</h3>${form}${res}</div>`;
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
    profileSeen = r.activeProfile;
    tune.port = state.port;
    tune.edits = {};
  }
  const L = tune.layout;
  const subs: Array<[typeof tune.sub, string]> = [['pid', 'PID Settings'], ['rates', 'Rateprofile Settings'], ['filters', 'Filter Settings']];
  const ap = tune.activeProfile ?? 0;
  const profileBar = `<div class="card profile-bar"><label>PID profile
      <select id="tune-profile">${[0, 1, 2, 3].map((i) => `<option value="${i}" ${i === ap ? 'selected' : ''}>${i}${pidLabel(i) ? `: ${esc(pidLabel(i)!)}` : ''}</option>`).join('')}</select></label>
    <span class="muted small-text">Picks which profile you are looking at and editing. If auto_profile_cell_count is set on a profile, the battery picks it when the quad powers up, so plug the battery in before USB. Name your profiles in the My quad card on Home.</span>
    ${hasProfileLabels() && ap !== mainProfile() ? `<div class="problem">You are editing profile ${ap}, not your main profile ${mainProfile()}${pidLabel(mainProfile()) ? ` (${esc(pidLabel(mainProfile())!)})` : ''}.</div>` : ''}</div>`;
  const subnav = `<div class="subtabs">${subs.map(([id, label]) => `<button data-sub="${id}" class="${tune.sub === id ? 'active' : ''}">${label}</button>`).join('')}</div>`;
  const pidTable = `<div class="card"><h3>PID profile ${tune.activeProfile}${tune.activeProfile !== undefined && pidLabel(tune.activeProfile) ? ` (${esc(pidLabel(tune.activeProfile)!)})` : ''}</h3>
    <table class="pidtable"><tr><th></th>${L.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>
    ${L.table.map((row, i) => `<tr><td>${['Roll', 'Pitch', 'Yaw'][i]}</td>${row.map((n) => `<td>${tuneInput(n)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const sections = L.sections
    .filter((sec) => sec.tab === tune.sub)
    .map((sec) => `<div class="card"><h3>${esc(sec.title)}</h3>${sec.note ? `<p class="muted small-text">${esc(sec.note)}</p>` : ''}
      ${sec.id === 'rates' ? rateSummary() : ''}
      <table class="kv tunekv">${sec.fields.map((f) => `<tr><td>${esc(f.label)}${f.help ? `<div class="muted small-text">${esc(f.help)}</div>` : ''}</td><td>${tuneInput(f.name)}</td><td class="muted small-text">${esc(f.name)}</td></tr>`).join('')}</table></div>`)
    .join('');
  const nEdits = Object.entries(tune.edits).filter(([k, v]) => tune.values![k] !== v).length;
  const msg = tune.msg ? `<div class="${tune.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(tune.msg.text)}</div>` : '';
  const bar = `<div class="card savebar">${msg}
    <div class="row"><button id="tune-apply" class="primary" ${nEdits ? '' : 'disabled'}>Apply ${nEdits || ''} change${nEdits === 1 ? '' : 's'}</button>
    <button id="tune-discard" ${nEdits ? '' : 'disabled'}>Discard edits</button>
    <button id="tune-reload">Reload from FC</button>
    <button id="tune-save" ${state.unsaved ? '' : 'disabled'}>Save to FC</button>
    <span class="muted small-text">${state.unsaved ? 'Applied but not saved: the FC forgets them on reboot until you Save.' : 'Apply sends changes to the FC; Save keeps them (and reboots it).'}</span></div></div>`;
  return `<h2>PID Tuning</h2>${profileBar}${feelCard()}${wizardCard()}${subnav}${tune.sub === 'pid' ? pidTable : ''}${tune.sub === 'filters' ? propFilterCard() : ''}${sections}${bar}`;
}

function readWizardForm(): WizardIn {
  const v = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value;
  const w = Number(v('wiz-weight'));
  return {
    ...wiz.input!,
    propIn: Number(v('wiz-prop')) || 5,
    cells: Number(v('wiz-cells')) || 6,
    weightG: w > 0 ? w : undefined,
    aggressiveProps: v('wiz-props') === '1',
    style: v('wiz-style') as WizardIn['style'],
    feel: v('wiz-feel') as WizardIn['feel'],
    includeRates: (document.getElementById('wiz-rates') as HTMLInputElement).checked,
  };
}


function wireTune() {
  document.getElementById('tune-profile')?.addEventListener('change', async (e) => {
    const sel = e.target as HTMLSelectElement;
    const n = Number(sel.value);
    if (Object.keys(tune.edits).length && !confirm(`You have changes on this tab that aren't applied yet. Switching to profile ${n} throws them away. Switch anyway?`)) {
      sel.value = String(tune.activeProfile ?? 0);
      return;
    }
    sel.disabled = true;
    const r = await window.omni.run(`profile ${n}`);
    state = r.state;
    tune.values = undefined;
    tune.msg = r.policy.verdict === 'deny' ? { kind: 'stop', text: r.policy.reason ?? 'Refused.' } : { kind: 'ok', text: `Now showing PID profile ${n}${pidLabel(n) ? ` (${pidLabel(n)})` : ''}.` };
    render();
  });
  if (!feel.goals && document.querySelector('.card.feel')) window.omni.feelGoals().then((g) => { feel.goals = g; render(); });
  document.querySelectorAll<HTMLButtonElement>('[data-feel]').forEach((b) => b.addEventListener('click', async () => {
    feel.goal = b.dataset.feel!;
    feel.result = await window.omni.feelNudge(feel.goal, { ...tune.values, ...tune.edits });
    render();
  }));
  document.getElementById('prop-blades')?.addEventListener('change', (e) => {
    propF.blades = Number((e.target as HTMLSelectElement).value);
    propF.data = undefined;
    render();
  });
  document.getElementById('rg-compare')?.addEventListener('change', (e) => {
    rg.compareId = (e.target as HTMLSelectElement).value;
    render();
  });
  const useRates = (vals: Record<string, string> | undefined, text: string) => {
    for (const [k, val] of Object.entries(vals ?? {})) if (String(tune.values?.[k] ?? '').toUpperCase() !== val.toUpperCase()) tune.edits[k] = val; else delete tune.edits[k];
    tune.msg = { kind: 'ok', text };
    render();
  };
  document.getElementById('rg-use')?.addEventListener('click', () => useRates(rg.info?.compare?.values, 'Rates added as edits (highlighted). Press Apply to try them, then Save if you like them.'));
  document.getElementById('rg-actual')?.addEventListener('click', () => useRates(rg.info?.asActual?.values, 'ACTUAL rates with the same feel added as edits (highlighted). Press Apply, then Save.'));
  document.getElementById('prop-use')?.addEventListener('click', () => {
    for (const [k, v] of Object.entries(propF.data?.suggestion.values ?? {})) tune.edits[k] = v;
    tune.msg = { kind: 'ok', text: 'Prop setting added as edits (highlighted). Press Apply, fly a pack, then Save if you like it.' };
    render();
  });
  document.getElementById('feel-use')?.addEventListener('click', () => {
    for (const x of feel.result?.suggestions ?? []) tune.edits[x.name] = x.value;
    tune.msg = { kind: 'ok', text: 'Feel step added as edits (highlighted). Press Apply to try it; Save only after a test pack you liked.' };
    feel.result = undefined;
    feel.goal = undefined;
    render();
  });
  document.getElementById('wiz-open')?.addEventListener('click', async () => {
    wiz.input = wiz.input ?? (await window.omni.wizardDefaults());
    wiz.open = true;
    render();
  });
  document.getElementById('wiz-close')?.addEventListener('click', () => {
    wiz.open = false;
    wiz.result = undefined;
    render();
  });
  document.getElementById('wiz-go')?.addEventListener('click', async () => {
    wiz.input = readWizardForm();
    wiz.result = await window.omni.wizardSuggest(wiz.input);
    render();
  });
  document.getElementById('wiz-use')?.addEventListener('click', () => {
    const cur = { ...tune.values };
    for (const x of wiz.result ?? []) if (String(cur[x.name] ?? '').toUpperCase() !== x.value.toUpperCase()) tune.edits[x.name] = x.value;
    tune.msg = { kind: 'ok', text: 'Wizard suggestions added as edits. Review them on the PID, Rates and Filter pages, then Apply.' };
    wiz.open = false;
    wiz.result = undefined;
    render();
  });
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

// ---------------- standard Betaflight tabs (Configuration, Receiver, Ports, Modes, Power, Failsafe, OSD, Blackbox, Motors) ----------------

const cfg: {
  layout?: CfgLayout;
  data?: CfgData;
  port?: string;
  meta: Record<string, SettingMeta>;
  edits: Record<string, string>;
  feat: Record<string, boolean>;
  ports?: PortCfg[];
  aux?: AuxRange[];
  osd?: OsdItem[];
  map?: string;
  msg?: { kind: 'ok' | 'stop'; text: string };
  sd?: string;
  leds?: LedT[];
  ledSel?: number;
  adj?: AdjRangeT[];
  vtxR?: VtxRangeT[];
  beep?: { beeper: Record<string, boolean>; beacon: Record<string, boolean> };
  res?: Record<string, string>;
  vtxPow?: { values: number[]; labels: string[] };
  vtxInfo?: string;
} = { meta: {}, edits: {}, feat: {} };

async function cfgLoad(fresh = false) {
  if (!cfg.layout) cfg.layout = await window.omni.cfgLayout();
  if (fresh || !cfg.data || cfg.port !== state.port) {
    cfg.data = await window.omni.cfgRead(fresh);
    profileSeen = cfg.data.activeProfile;
    cfg.port = state.port;
    cfg.edits = {};
    cfg.feat = {};
    cfg.ports = undefined;
    cfg.aux = undefined;
    cfg.osd = undefined;
    cfg.map = undefined;
    cfg.leds = undefined;
    cfg.adj = undefined;
    cfg.vtxR = undefined;
    cfg.vtxPow = undefined;
    cfg.beep = undefined;
    cfg.res = undefined;
  }
}

function notConnected(title: string): string {
  return `<h2>${esc(title)}</h2><div class="card"><p>Connect in <b>Betaflight</b> mode to see and change these settings.</p></div>`;
}

function cfgInput(name: string): string {
  const v = cfg.data!.values;
  const m = cfg.meta[name];
  const cur = v[name];
  if (cur === undefined) return `<span class="muted" title="${esc(name)}">not on this firmware</span>`;
  const val = cfg.edits[name] ?? cur;
  const changed = cfg.edits[name] !== undefined && cfg.edits[name] !== cur ? ' changed' : '';
  let dis = '';
  if (m?.locked) dis = 'Locked by your rules';
  const title = esc(`${name}${m?.min !== undefined ? ` (${m.min}–${m.max})` : ''}${dis ? ` · ${dis}` : ''}`);
  const lock = m?.locked ? ` 🔒${unlockBtn(`set:${name}`)}` : '';
  if (m?.options) return `<select class="tune${changed}" data-cfg="${esc(name)}" title="${title}" ${dis ? 'disabled' : ''}>${m.options.map((o) => `<option ${o.toUpperCase() === val.toUpperCase() ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${lock}`;
  if (m?.string) return `<input type="text" class="tune${changed}" data-cfg="${esc(name)}" value="${esc(val === '-' ? '' : val)}" maxlength="${m.string.max}" title="${title}" ${dis ? 'disabled' : ''}>${lock}`;
  if (m?.array) return `<input type="text" class="tune num${changed}" data-cfg="${esc(name)}" value="${esc(val)}" title="${title} · ${m.array} numbers, comma separated" ${dis ? 'disabled' : ''}>${lock}`;
  return `<input type="number" class="tune num${changed}" data-cfg="${esc(name)}" value="${esc(val)}" ${m?.min !== undefined ? `min="${m.min}" max="${m.max}"` : ''} title="${title}" ${dis ? 'disabled' : ''}>${lock}`;
}

function cfgMsg(): string {
  return cfg.msg ? `<div class="${cfg.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(cfg.msg.text)}</div>` : '';
}

function saveBar(pending: number, applyId: string): string {
  return `<div class="card savebar">${cfgMsg()}
    <div class="row"><button id="${applyId}" class="primary" ${pending ? '' : 'disabled'}>Apply ${pending || ''} change${pending === 1 ? '' : 's'}</button>
    <button id="cfg-discard" ${pending ? '' : 'disabled'}>Discard edits</button>
    <button id="cfg-reload">Reload from FC</button>
    <button id="cfg-save" ${state.unsaved ? '' : 'disabled'}>Save to FC</button>
    <span class="muted small-text">${state.unsaved ? 'Applied but not saved: the FC forgets them on reboot until you Save.' : 'Apply sends changes to the FC; Save keeps them (and reboots it).'}</span></div></div>`;
}

async function settingsTab(id: string): Promise<string> {
  if (!cfg.layout) cfg.layout = await window.omni.cfgLayout();
  const spec = cfg.layout.tabs.find((t) => t.id === id)!;
  if (state.mode !== 'betaflight') return notConnected(spec.title);
  await cfgLoad();
  const names = spec.sections.flatMap((s) => s.fields.map((f) => f.name));
  const missing = names.filter((n) => !cfg.meta[n]);
  if (missing.length) Object.assign(cfg.meta, await window.omni.cfgMeta(missing));
  const sections = spec.sections
    .map((sec) => `<div class="card"><h3>${esc(sec.title)}</h3>${sec.note ? `<p class="muted small-text">${esc(sec.note)}</p>` : ''}
      <table class="kv tunekv">${sec.fields.map((f) => `<tr><td>${esc(f.label)}${f.help ? `<div class="muted small-text">${esc(f.help)}</div>` : ''}</td><td>${cfgInput(f.name)}</td><td class="muted small-text">${esc(f.name)}</td></tr>`).join('')}</table></div>`)
    .join('');
  let extra = '';
  if (id === 'configuration') extra = featuresCard() + beeperCard() + resourceCard();
  if (id === 'receiver') extra = mapCard();
  if (id === 'power') extra = powerLive();
  if (id === 'blackbox') extra = sdCard();
  if (id === 'osdsettings') extra = osdCard() + osdExtrasCard();
  if (id === 'vtx') extra = vtxCard();
  if (id === 'gps') extra = liveCard('gps');
  if (id === 'ledstrip') extra = ledCard();
  if (id === 'motors') extra = liveCard('motors') + motorTestCard() + motorWizardCard();
  const pending = Object.entries(cfg.edits).filter(([k, v]) => cfg.data!.values[k] !== v).length + Object.keys(cfg.feat).length + (cfg.map && cfg.map !== cfg.data!.map ? 1 : 0) + osdPending() + ledPending() + vtxPending() + beepPending();
  const first = id === 'power' || id === 'osdsettings' || id === 'vtx' || id === 'gps';
  return `<h2>${esc(spec.title)}</h2>${spec.intro ? `<div class="problem info">${esc(spec.intro)}</div>` : ''}${id === 'receiver' ? liveCard('receiver') : ''}${first ? extra + sections : sections + extra}${saveBar(pending, 'cfg-apply')}`;
}

// ---- Beeper, resources, OSD warnings/stats/timers ----
function beepPending(): number {
  return cfg.beep ? Object.keys(cfg.beep.beeper).length + Object.keys(cfg.beep.beacon).length : 0;
}
function beeperCard(): string {
  const x = cfg.data!.extra;
  if (!x?.beepers?.length) return '';
  const list = (cmd: 'beeper' | 'beacon', items: BeepT[]) => items.map((b) => {
    const ch = cfg.beep?.[cmd][b.name];
    const on = ch ?? b.on;
    return `<label class="${ch !== undefined ? 'changed' : ''}"><input type="checkbox" data-beep="${cmd}" value="${esc(b.name)}" ${on ? 'checked' : ''}> ${esc(b.label)} <span class="muted small-text">${esc(b.name)}</span></label>`;
  }).join('');
  return `<div class="card"><h3>Beeper</h3><p class="muted small-text">When the buzzer beeps, like Configurator's Beeper configuration. Ticked = beeps.</p>
    <div class="features">${list('beeper', x.beepers)}</div>
    ${x.beacons?.length ? `<h4>DShot beacon (motors beep)</h4><p class="muted small-text">Used to find a lost quad. Motors beep when these happen.</p><div class="features">${list('beacon', x.beacons)}</div>` : ''}</div>`;
}
function resourceCard(): string {
  const rs = cfg.data!.extra?.resources ?? [];
  if (!rs.length) return '';
  const key = (r: ResT) => `${r.fn} ${r.index}`;
  const changed = Object.entries(cfg.res ?? {}).filter(([k, v]) => rs.find((r) => key(r) === k)?.pin !== v.toUpperCase()).length;
  return `<div class="card"><details ${cfg.res ? 'open' : ''}><summary><h3 style="display:inline-flex">Resource remap (advanced)</h3> <span class="muted small-text">which pad each function uses</span></summary>
    <div class="problem">Only change these if you know the pad: a wrong pin can stop motors or the receiver working. A full backup is taken before anything is sent, and nothing is kept until you Save.</div>
    <table class="kv small-text res-table"><tr><th>Function</th><th>#</th><th>Pin</th></tr>
    ${rs.map((r) => { const v = cfg.res?.[key(r)] ?? r.pin; return `<tr${v.toUpperCase() !== r.pin ? ' class="changed"' : ''}><td>${esc(r.fn)}</td><td>${r.index}</td><td><input class="num" style="width:80px" maxlength="4" value="${esc(v)}" data-res="${esc(key(r))}"></td></tr>`; }).join('')}</table>
    <div class="row"><button id="res-apply" ${changed ? '' : 'disabled'}>Apply ${changed || ''} pin change${changed === 1 ? '' : 's'}</button><button id="res-undo" ${changed ? '' : 'disabled'}>Undo pin edits</button></div></details></div>`;
}
function osdExtrasCard(): string {
  const L = cfg.layout!;
  const v = (n: string) => Number(cfg.edits[n] ?? cfg.data!.values[n] ?? NaN);
  const chg = (n: string) => (cfg.edits[n] !== undefined && cfg.edits[n] !== cfg.data!.values[n] ? ' changed' : '');
  const bits = (n: string, labels: string[]) => {
    const m = v(n);
    if (Number.isNaN(m)) return '<p class="muted">Not on this firmware.</p>';
    return `<div class="features${chg(n)}">${labels.map((l, i) => `<label><input type="checkbox" data-bit="${n}" value="${i}" ${(m >>> i) & 1 ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>`;
  };
  const timer = (n: string, label: string) => {
    const raw = v(n);
    if (Number.isNaN(raw)) return '';
    const t = { source: raw & 0x0f, precision: (raw >> 4) & 0x0f, alarm: (raw >> 8) & 0xff };
    const sel = (k: string, opts: string[], cur: number) => `<select data-tim="${n}" data-k="${k}">${opts.map((o, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    return `<tr class="${chg(n).trim()}"><td>${label}</td><td>${sel('source', L.timerSources, t.source)}</td><td>${sel('precision', L.timerPrecisions, t.precision)}</td>
      <td>alarm at <input type="number" class="num" style="width:70px" min="0" max="255" value="${t.alarm}" data-tim="${n}" data-k="alarm"> min (0 = none)</td></tr>`;
  };
  return `<div class="card"><h3>Warnings</h3><p class="muted small-text">Which warnings the OSD may show (the Warnings element must be on screen).</p>${bits('osd_warn_bitmask', L.osdWarnings)}</div>
    <div class="card"><h3>Statistics after landing</h3><p class="muted small-text">What the stats screen shows after you disarm.</p>${bits('osd_stat_bitmask', L.osdStats)}</div>
    <div class="card"><h3>Timers</h3><table class="kv">${timer('osd_tim1', 'Timer 1')}${timer('osd_tim2', 'Timer 2')}</table></div>`;
}

function featuresCard(): string {
  const f = cfg.data!.features;
  const all = [...new Set([...f.enabled, ...f.available])].filter((n) => cfg.layout!.featureLabels[n]);
  if (!all.length) return '';
  const on = (n: string) => (cfg.feat[n] ?? f.enabled.includes(n));
  return `<div class="card"><h3>Features</h3><div class="features">${all
    .map((n) => `<label class="${cfg.feat[n] !== undefined ? 'changed' : ''}"><input type="checkbox" data-feat="${esc(n)}" ${on(n) ? 'checked' : ''}> ${esc(cfg.layout!.featureLabels[n])} <span class="muted small-text">${esc(n)}</span></label>`)
    .join('')}</div></div>`;
}

function mapCard(): string {
  const cur = cfg.data!.map ?? 'AETR1234';
  const val = cfg.map ?? cur;
  const opts = [...new Set(['AETR1234', 'TAER1234', cur])];
  return `<div class="card"><h3>Channel map</h3><p class="muted small-text">Order of Aileron (roll), Elevator (pitch), Throttle, Rudder (yaw). ExpressLRS and most EdgeTX radios use AETR1234.</p>
    <select id="cfg-map" class="tune${val !== cur ? ' changed' : ''}">${opts.map((o) => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
}

function powerLive(): string {
  const st = cfg.data!.status ?? state.identity?.status;
  if (!st || st.voltage === undefined) return '';
  return `<div class="card"><h3>Battery now</h3><p><b>${st.voltage.toFixed(2)} V</b>, ${st.cellCount}S (${esc(st.batteryState ?? '')})${st.cellCount ? `, ${(st.voltage / st.cellCount).toFixed(2)} V per cell` : ''}. Read when you connected.</p></div>`;
}

function sdCard(): string {
  return `<div class="card"><h3>SD card</h3>${cfg.sd !== undefined ? `<pre class="cli-out small-pre">${esc(cfg.sd)}</pre>` : '<p class="muted">Press Check to read the SD card status.</p>'}
    <div class="row"><button id="cfg-sd">Check SD card</button><button id="cfg-msc">Open SD card as a USB drive…</button></div>
    <p class="muted small-text">The USB drive mode reboots the FC so Windows can read your logs. Unplug USB to go back.</p></div>`;
}

// ---- OSD elements ----
const OSD_COLS = 30;
function osdRows(): number {
  return (cfg.edits.vcd_video_system ?? cfg.data!.values.vcd_video_system ?? 'PAL').toUpperCase() === 'NTSC' ? 13 : 16;
}
function osdPending(): number {
  if (!cfg.osd) return 0;
  return cfg.osd.filter((o) => {
    const c = cfg.data!.osd.find((x) => x.name === o.name)!;
    return c.x !== o.x || c.y !== o.y || c.visible !== o.visible;
  }).length;
}
function osdLabel(name: string): string {
  return name.replace(/^osd_/, '').replace(/_pos$/, '').replace(/_/g, ' ');
}
function osdCard(): string {
  if (!cfg.osd) cfg.osd = cfg.data!.osd.map((o) => ({ ...o }));
  const rows = osdRows();
  const grid: string[][] = Array.from({ length: rows }, () => Array(OSD_COLS).fill(''));
  for (const o of cfg.osd) if (o.visible && o.y < rows && o.x < OSD_COLS) {
    const lbl = osdLabel(o.name).toUpperCase().slice(0, 8);
    for (let i = 0; i < lbl.length && o.x + i < OSD_COLS; i++) grid[o.y][o.x + i] = lbl[i];
  }
  const preview = `<div class="osd-preview">${grid.map((r) => `<div>${r.map((c) => `<span>${c ? esc(c) : '&nbsp;'}</span>`).join('')}</div>`).join('')}</div>`;
  const list = [...cfg.osd]
    .sort((a, b) => Number(b.visible) - Number(a.visible) || a.name.localeCompare(b.name))
    .map((o) => {
      const c = cfg.data!.osd.find((x) => x.name === o.name)!;
      const ch = c.x !== o.x || c.y !== o.y || c.visible !== o.visible ? ' class="changed"' : '';
      return `<tr${ch}><td><label><input type="checkbox" data-osdvis="${esc(o.name)}" ${o.visible ? 'checked' : ''}> ${esc(osdLabel(o.name))}</label></td>
        <td>x <input type="number" class="num tune" data-osdx="${esc(o.name)}" value="${o.x}" min="0" max="${OSD_COLS - 1}"></td>
        <td>y <input type="number" class="num tune" data-osdy="${esc(o.name)}" value="${o.y}" min="0" max="${rows - 1}"></td></tr>`;
    })
    .join('');
  return `<div class="card"><h3>Preview (${rows === 13 ? 'NTSC' : 'PAL'}, OSD profile 1)</h3>${preview}</div>
    <div class="card"><h3>Elements</h3><p class="muted small-text">Tick to show an element, then set its column (x) and row (y).</p><table class="list osd-list">${list}</table></div>`;
}

// ---- Ports ----
function portsTabHtml(): string {
  const L = cfg.layout!;
  if (!cfg.ports) cfg.ports = cfg.data!.ports.map((p) => ({ ...p }));
  const baudSel = (key: string, id: number, val: number) => `<select class="tune" data-pbaud="${key}" data-pid="${id}">${L.bauds.map((b) => `<option value="${b}" ${b === val ? 'selected' : ''}>${b === 0 ? 'AUTO' : b}</option>`).join('')}</select>`;
  const groupSel = (g: string, p: PortCfg) => {
    const opts = L.portGroups[g].options;
    const cur = Object.entries(opts).find(([, bit]) => bit && p.mask & bit)?.[1] ?? 0;
    return `<select class="tune" data-pgroup="${g}" data-pid="${p.id}">${Object.entries(opts).map(([label, bit]) => `<option value="${bit}" ${bit === cur ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  };
  const rows = cfg.ports
    .map((p) => {
      const orig = cfg.data!.ports.find((x) => x.id === p.id)!;
      const ch = JSON.stringify(orig) !== JSON.stringify(p) ? ' class="changed"' : '';
      return `<tr${ch}><td><b>${esc(p.name)}</b></td>
      <td><input type="checkbox" data-pbit="1" data-pid="${p.id}" ${p.mask & 1 ? 'checked' : ''} ${p.id === 20 ? 'disabled title="USB must keep MSP"' : ''}> ${baudSel('mspBaud', p.id, p.mspBaud)}</td>
      <td><input type="checkbox" data-pbit="64" data-pid="${p.id}" ${p.mask & 64 ? 'checked' : ''}></td>
      <td>${groupSel('telemetry', p)} ${baudSel('telemetryBaud', p.id, p.telemetryBaud)}</td>
      <td>${groupSel('sensors', p)} ${baudSel('gpsBaud', p.id, p.gpsBaud)}</td>
      <td>${groupSel('peripherals', p)} ${baudSel('blackboxBaud', p.id, p.blackboxBaud)}</td></tr>`;
    })
    .join('');
  const pending = cfg.ports.filter((p) => JSON.stringify(p) !== JSON.stringify(cfg.data!.ports.find((x) => x.id === p.id))).length;
  return `<h2>Ports</h2>
    <div class="problem info">A wrong port setting can cut off your receiver or VTX. Every change asks first, and nothing is kept until you Save.</div>
    <div class="card ports"><table class="list"><tr class="muted"><td>Identifier</td><td>Configuration/MSP</td><td>Serial RX</td><td>Telemetry output</td><td>Sensor input</td><td>Peripherals</td></tr>${rows}</table></div>
    ${saveBar(pending, 'ports-apply')}`;
}
async function portsTab(): Promise<string> {
  if (state.mode !== 'betaflight') return notConnected('Ports');
  await cfgLoad();
  return portsTabHtml();
}

// ---- Modes ----

// ---------------- live view (Receiver bars, Modes switches) ----------------
let liveOn = false;
let liveTimer: ReturnType<typeof setTimeout> | undefined;
let liveMsg = '';
const CH_NAMES = ['Roll', 'Pitch', 'Throttle', 'Yaw'];

type LiveKind = 'receiver' | 'modes' | 'sensors' | 'setup' | 'gps' | 'motors';
const LIVE_WHAT: Record<LiveKind, [string, string]> = {
  receiver: ['stick and switch positions', 'Show live sticks'],
  modes: ['switch positions and which modes are on', 'Show live switches'],
  sensors: ['gyro, accelerometer and barometer', 'Start sensors'],
  setup: ['how the quad is tilted', 'Start live model'],
  gps: ['GPS fix and satellites', 'Show live GPS'],
  motors: ['motor outputs', 'Start live view'],
};
function liveCard(kind: LiveKind): string {
  const what = LIVE_WHAT[kind][0];
  const btn = liveOn
    ? '<button id="live-stop">Stop live view</button>'
    : `<button id="live-start" ${state.unsaved ? 'disabled' : ''}>${LIVE_WHAT[kind][1]}</button>`;
  const note = state.unsaved
    ? 'Save or discard your changes first: the live view restarts the FC once.'
    : `Restarts the FC once (like closing the CLI in Betaflight).${kind === 'motors' ? '' : ' Props off is not needed: nothing spins.'}`;
  if (kind !== 'receiver' && kind !== 'modes') {
    return `<div class="card"><h3>Live ${kind === 'setup' ? 'model' : kind === 'gps' ? 'GPS' : kind === 'motors' ? 'view' : 'sensors'}</h3><p>${btn} <span class="muted small-text">${liveOn ? `Showing live ${what}.` : note}</span></p>
    ${liveMsg ? `<div class="problem warn">${esc(liveMsg)}</div>` : ''}${liveOn && kind === 'gps' ? gpsLiveHtml() : ''}</div>`;
  }
  const bars = kind === 'receiver'
    ? `<div id="live-bars">${Array.from({ length: 12 }, (_, i) => `<div class="livebar"><span class="lb-name">${i < 4 ? CH_NAMES[i] : `AUX${i - 3}`}</span><div class="lb-track"><i id="lb-${i}"></i></div><span class="lb-val" id="lv-${i}">-</span></div>`).join('')}</div>`
    : '';
  return `<div class="card"><h3>Live ${kind === 'receiver' ? 'preview' : 'switches'}</h3><p>${btn} <span class="muted small-text">${liveOn ? `Showing live ${what}.` : note}</span></p>
    ${liveMsg ? `<div class="problem warn">${esc(liveMsg)}</div>` : ''}${liveOn ? bars : ''}</div>`;
}

function stopLivePolling() {
  if (liveTimer) clearTimeout(liveTimer);
  liveTimer = undefined;
}

function wireLive() {
  document.getElementById('live-start')?.addEventListener('click', async () => {
    liveMsg = '';
    (document.getElementById('live-start') as HTMLButtonElement).disabled = true;
    (document.getElementById('live-start') as HTMLButtonElement).textContent = 'Restarting the FC…';
    const r = await window.omni.liveStart();
    state = r.state;
    liveOn = r.ok;
    if (!r.ok) liveMsg = r.message ?? 'Could not start the live view.';
    render();
  });
  document.getElementById('live-stop')?.addEventListener('click', async () => {
    stopLivePolling();
    liveOn = false;
    await window.omni.liveStop().catch(() => undefined);
    render();
  });
  if (liveOn && LIVE_TABS[activeTab]) pollLive();
}

/** What each live screen reads, and how often (ms). */
const LIVE_TABS: Record<string, { parts: string[]; every: number }> = {
  receiver: { parts: ['rc', 'modes'], every: 100 },
  radio: { parts: ['rc', 'modes'], every: 100 },
  modes: { parts: ['rc', 'modes'], every: 100 },
  sensors: { parts: ['imu', 'altitude'], every: 50 },
  setup: { parts: ['attitude'], every: 50 },
  gps: { parts: ['gps'], every: 500 },
  motors: { parts: ['motors'], every: 150 },
};

async function pollLive() {
  stopLivePolling();
  const want = activeTab;
  const cfgL = LIVE_TABS[want];
  if (!cfgL) return;
  try {
    const s = await window.omni.liveSample(cfgL.parts);
    if (activeTab !== want || !liveOn) return;
    onLiveSample(want, s);
    s.channels.slice(0, 12).forEach((v, i) => {
      const bar = document.getElementById(`lb-${i}`);
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, ((v - 1000) / 1000) * 100))}%`;
      const t = document.getElementById(`lv-${i}`);
      if (t) t.textContent = String(v);
    });
    document.querySelectorAll<HTMLElement>('.rangebar i[data-ch]').forEach((m) => {
      const v = s.channels[4 + Number(m.dataset.ch)];
      m.hidden = v === undefined;
      if (v !== undefined) m.style.left = `${Math.max(0, Math.min(100, ((v - 900) / 1200) * 100))}%`;
    });
    document.querySelectorAll<HTMLElement>('tr[data-mode]').forEach((tr) => tr.classList.toggle('mode-on', s.activeModes.includes(Number(tr.dataset.mode))));
  } catch (err) {
    liveOn = false;
    const m = String((err as Error)?.message ?? err);
    liveMsg = /live view is off/i.test(m) ? '' : `Live view stopped: ${m}`;
    render();
    return;
  }
  liveTimer = setTimeout(pollLive, cfgL.every);
}

async function modesTab(): Promise<string> {
  if (state.mode !== 'betaflight') return notConnected('Modes');
  await cfgLoad();
  const L = cfg.layout!;
  if (!cfg.aux) cfg.aux = cfg.data!.aux.map((a) => ({ ...a }));
  const inUse = cfg.aux.filter((a) => a.end > a.start);
  const chan = (a: AuxRange, locked: boolean) => `<select class="tune" data-aux="channel" data-slot="${a.slot}" ${locked ? 'disabled' : ''}>${Array.from({ length: 12 }, (_, i) => `<option value="${i}" ${i === a.channel ? 'selected' : ''} ${lockedAux(i) && !locked ? 'disabled' : ''}>AUX${i + 1}${lockedAux(i) ? ` (${esc(myQuad!.protectedAux.find((x) => x.channel === i)!.label)}, locked)` : ''}</option>`).join('')}</select>`;
  const modeSel = (a: AuxRange, locked: boolean) => `<select class="tune" data-aux="modeId" data-slot="${a.slot}" ${locked ? 'disabled' : ''}>${Object.entries(L.modeNames).map(([id, n]) => `<option value="${id}" ${Number(id) === a.modeId ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const rows = inUse
    .sort((a, b) => a.modeId - b.modeId || a.slot - b.slot)
    .map((a) => {
      const locked = lockedAux(a.channel) && (cfg.data!.aux.find((x) => x.slot === a.slot)?.channel ?? -1) === a.channel;
      const orig = cfg.data!.aux.find((x) => x.slot === a.slot)!;
      const ch = JSON.stringify(orig) !== JSON.stringify(a) ? ' class="changed"' : '';
      return `<tr${ch} data-mode="${a.modeId}"><td>${modeSel(a, locked)}${locked ? ` 🔒${unlockBtn(`aux:${a.channel}`)}` : ''}</td><td>${chan(a, locked)}</td>
        <td class="nowrap"><input type="number" class="num tune" step="25" min="900" max="2100" data-aux="start" data-slot="${a.slot}" value="${a.start}" ${locked ? 'disabled' : ''}> –
        <input type="number" class="num tune" step="25" min="900" max="2100" data-aux="end" data-slot="${a.slot}" value="${a.end}" ${locked ? 'disabled' : ''}></td>
        <td><div class="rangebar"><span style="left:${((a.start - 900) / 1200) * 100}%;width:${((a.end - a.start) / 1200) * 100}%"></span><i data-ch="${a.channel}" hidden></i></div></td>
        <td>${locked ? '' : `<button class="small" data-auxdel="${a.slot}">Remove</button>`}</td></tr>`;
    })
    .join('');
  const pending = cfg.aux.filter((a) => JSON.stringify(a) !== JSON.stringify(cfg.data!.aux.find((x) => x.slot === a.slot))).length;
  return `<h2>Modes</h2>
    <p class="muted">Same as Betaflight: each mode is on while its AUX channel is inside the range.${lockedAuxText() ? ` Locked in your My quad profile: ${esc(lockedAuxText())}.` : ''}</p>
    <div class="card"><table class="list"><tr class="muted"><td>Mode</td><td>Channel</td><td>Range (µs)</td><td></td><td></td></tr>${rows || '<tr><td class="muted">No modes set.</td></tr>'}</table>
    <p><button id="aux-add">Add range</button></p></div>
    ${liveCard('modes')}
    ${saveBar(pending, 'modes-apply')}`;
}

async function afterApply(r: ApplyResult) {
  state = r.state;
  if (r.errors.length) cfg.msg = { kind: 'stop', text: r.errors.join(' ') };
  else {
    cfg.msg = { kind: 'ok', text: r.applied.length ? `Applied: ${r.applied.join(', ')}. Not saved yet.` : 'Nothing to change.' };
    cfg.data = undefined; // re-read from the FC
    tune.values = undefined;
  }
  render();
}

function wireCfg() {
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-cfg]').forEach((el) =>
    el.addEventListener('change', () => {
      cfg.edits[el.dataset.cfg!] = el.value === '' && cfg.meta[el.dataset.cfg!]?.string ? '-' : el.value;
      cfg.msg = undefined;
      render();
    }),
  );
  document.querySelectorAll<HTMLInputElement>('[data-feat]').forEach((el) =>
    el.addEventListener('change', () => {
      const n = el.dataset.feat!;
      if (el.checked === cfg.data!.features.enabled.includes(n)) delete cfg.feat[n];
      else cfg.feat[n] = el.checked;
      render();
    }),
  );
  document.getElementById('cfg-map')?.addEventListener('change', (e) => {
    cfg.map = (e.target as HTMLSelectElement).value;
    render();
  });
  const discard = document.getElementById('cfg-discard');
  discard?.addEventListener('click', () => {
    cfg.edits = {};
    cfg.feat = {};
    cfg.ports = undefined;
    cfg.aux = undefined;
    cfg.osd = undefined;
    cfg.map = undefined;
    cfg.leds = undefined;
    cfg.adj = undefined;
    cfg.vtxR = undefined;
    cfg.vtxPow = undefined;
    cfg.beep = undefined;
    cfg.res = undefined;
    cfg.msg = undefined;
    render();
  });
  document.getElementById('cfg-reload')?.addEventListener('click', () => {
    cfg.data = undefined;
    cfg.msg = undefined;
    render();
  });
  document.getElementById('cfg-save')?.addEventListener('click', async () => {
    if (!confirm('Save writes your changes to the FC and reboots it. Go ahead?')) return;
    const r = await window.omni.run('save', true);
    state = r.state;
    cfg.data = undefined;
    tune.values = undefined;
    activeTab = 'setup';
    render();
    alert('Saved. The FC rebooted: click Connect to continue (a new backup is made).');
  });
  document.getElementById('cfg-apply')?.addEventListener('click', async () => {
    const edits = Object.fromEntries(Object.entries(cfg.edits).filter(([k, v]) => cfg.data!.values[k] !== v));
    let r: ApplyResult | undefined;
    if (Object.keys(edits).length) r = await window.omni.applySettings(edits);
    if ((!r || !r.errors.length) && Object.keys(cfg.feat).length) {
      if (!confirm(`Change features: ${Object.entries(cfg.feat).map(([n, on]) => `${on ? 'turn on' : 'turn off'} ${n}`).join(', ')}?`)) return;
      const f = await window.omni.applyFeatures(cfg.feat);
      r = r ? { ...f, applied: [...r.applied, ...f.applied] } : f;
    }
    if ((!r || !r.errors.length) && cfg.map && cfg.map !== cfg.data!.map) {
      if (!confirm(`Change the channel map to ${cfg.map}? A wrong map mixes up your sticks.`)) return;
      const m = await window.omni.applyMap(cfg.map);
      r = r ? { ...m, applied: [...r.applied, ...m.applied] } : m;
    }
    if ((!r || !r.errors.length) && ledPending()) {
      const l = await window.omni.applyLeds(cfg.leds!);
      r = r ? { ...l, applied: [...r.applied, ...l.applied] } : l;
    }
    if ((!r || !r.errors.length) && beepPending()) {
      const b = await window.omni.applyBeeper(cfg.beep!);
      r = r ? { ...b, applied: [...r.applied, ...b.applied] } : b;
    }
    if ((!r || !r.errors.length) && vtxPending()) {
      const pw = vtxPowChanged() ? cfg.vtxPow : undefined;
      if (pw && !confirm(`Change the VTX power levels to ${pw.labels.join(', ')} (values ${pw.values.join(', ')})?\n\nThe values must be what your VTX expects (check its manual or the VTX table preset).`)) return;
      const v = await window.omni.applyVtx(vtxChanged(), pw);
      r = r ? { ...v, applied: [...r.applied, ...v.applied] } : v;
    }
    if ((!r || !r.errors.length) && osdPending()) {
      const o = await window.omni.applyOsd(cfg.osd!.map(({ name, x, y, visible }) => ({ name, x, y, visible })));
      r = r ? { ...o, applied: [...r.applied, ...o.applied] } : o;
    }
    if (r) await afterApply(r);
  });
  // OSD
  const osdItem = (n: string) => cfg.osd!.find((o) => o.name === n)!;
  document.querySelectorAll<HTMLInputElement>('[data-osdvis]').forEach((el) => el.addEventListener('change', () => { osdItem(el.dataset.osdvis!).visible = el.checked; render(); }));
  document.querySelectorAll<HTMLInputElement>('[data-osdx]').forEach((el) => el.addEventListener('change', () => { osdItem(el.dataset.osdx!).x = Number(el.value); render(); }));
  document.querySelectorAll<HTMLInputElement>('[data-osdy]').forEach((el) => el.addEventListener('change', () => { osdItem(el.dataset.osdy!).y = Number(el.value); render(); }));
  // SD card
  document.getElementById('cfg-sd')?.addEventListener('click', async () => {
    cfg.sd = await window.omni.sdInfo();
    render();
  });
  document.getElementById('cfg-msc')?.addEventListener('click', async () => {
    if (state.unsaved) return alert('Save or discard your changes first: USB drive mode reboots the FC.');
    if (!confirm('Reboot the FC as a USB drive so Windows can read the SD card? Unplug USB afterwards to go back to normal.')) return;
    const r = await window.omni.run('msc', true);
    state = r.state;
    render();
  });
  // Ports
  const port = (id: string) => cfg.ports!.find((p) => p.id === Number(id))!;
  document.querySelectorAll<HTMLInputElement>('[data-pbit]').forEach((el) =>
    el.addEventListener('change', () => {
      const p = port(el.dataset.pid!);
      const bit = Number(el.dataset.pbit);
      p.mask = el.checked ? p.mask | bit : p.mask & ~bit;
      render();
    }),
  );
  document.querySelectorAll<HTMLSelectElement>('[data-pgroup]').forEach((el) =>
    el.addEventListener('change', () => {
      const p = port(el.dataset.pid!);
      for (const bit of Object.values(cfg.layout!.portGroups[el.dataset.pgroup!].options)) p.mask &= ~bit;
      p.mask |= Number(el.value);
      render();
    }),
  );
  document.querySelectorAll<HTMLSelectElement>('[data-pbaud]').forEach((el) =>
    el.addEventListener('change', () => {
      (port(el.dataset.pid!) as unknown as Record<string, number>)[el.dataset.pbaud!] = Number(el.value);
      render();
    }),
  );
  document.getElementById('ports-apply')?.addEventListener('click', async () => {
    const changed = cfg.ports!.filter((p) => JSON.stringify(p) !== JSON.stringify(cfg.data!.ports.find((x) => x.id === p.id)));
    if (!confirm(`Change ${changed.map((p) => p.name).join(', ')}? A wrong setting can cut off your receiver or VTX until you fix it over USB.`)) return;
    await afterApply(await window.omni.applyPorts(cfg.ports!));
  });
  // Modes
  const aux = (slot: string) => cfg.aux!.find((a) => a.slot === Number(slot))!;
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-aux]').forEach((el) =>
    el.addEventListener('change', () => {
      (aux(el.dataset.slot!) as unknown as Record<string, number>)[el.dataset.aux!] = Number(el.value);
      render();
    }),
  );
  document.querySelectorAll<HTMLElement>('[data-auxdel]').forEach((el) =>
    el.addEventListener('click', () => {
      const a = aux(el.dataset.auxdel!);
      Object.assign(a, { modeId: 0, channel: 0, start: 900, end: 900, logic: 0, linkedTo: 0 });
      render();
    }),
  );
  document.getElementById('aux-add')?.addEventListener('click', () => {
    const free = cfg.aux!.find((a) => a.end <= a.start && JSON.stringify(a) === JSON.stringify(cfg.data!.aux.find((x) => x.slot === a.slot)));
    if (!free) return alert('All mode slots are in use.');
    Object.assign(free, { modeId: 1, channel: 3, start: 1300, end: 1700 });
    render();
  });
  document.getElementById('modes-apply')?.addEventListener('click', async () => {
    if (!confirm('Change your modes? This affects arming and flight modes. Test with props off before flying.')) return;
    await afterApply(await window.omni.applyModes(cfg.aux!));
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
  if (!cl.status) cl.status = await window.omni.claudeStatus().catch(() => undefined);
  const conn = state.mode === 'disconnected'
    ? 'Not connected. Props off, battery first, then plug in USB (or pick Bluetooth), then <b>Connect</b>.'
    : state.practice
      ? '<b>Practice mode:</b> a pretend quad, not your real one. Battery and sensor numbers are made up, and nothing here reaches a real quad.'
      : esc(state.identity?.summary ?? `Connected in ${state.mode} mode`);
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
    ${lookCard()}
    ${claudeHomeCard()}
    ${await myQuadCard()}
    ${await savedQuadsCard()}
    <div class="card"><h3>Recent activity</h3>${recent}<p><button data-go="journal">Open Journal</button></p></div>`;
}

// ---- My quad profile (Home): personal locks and labels, kept out of the app's code ----
const mq: { draft?: QuadProfileR; suggested?: Array<{ name: string; why: string }>; board?: string; open: boolean; msg?: { kind: 'ok' | 'stop'; text: string } } = { open: false };

async function myQuadCard(): Promise<string> {
  const g = await window.omni.profileGet();
  myQuad = g.profile;
  mq.suggested = g.suggested;
  mq.board = g.board;
  const d = mq.draft ?? (mq.draft = JSON.parse(JSON.stringify(g.profile)) as QuadProfileR);
  const locks = [...new Set([...(mq.suggested ?? []).map((x) => x.name), ...d.protectedSettings])];
  const why = (n: string) => mq.suggested?.find((x) => x.name === n)?.why ?? '';
  const summary = [
    d.board ? `board ${d.board}` : 'any board',
    d.protectedSettings.length ? `${d.protectedSettings.length} locked setting${d.protectedSettings.length === 1 ? '' : 's'}` : 'no locked settings',
    d.protectedAux.length ? `locked ${d.protectedAux.map((a) => `AUX${a.channel + 1}`).join(', ')}` : 'no locked switches',
    `${d.parts.length} part${d.parts.length === 1 ? '' : 's'}`,
  ].join(' · ');
  const auxOpts = (sel: number) => Array.from({ length: 12 }, (_, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>AUX${i + 1} (CH${i + 5})</option>`).join('');
  const msg = mq.msg ? `<div class="${mq.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(mq.msg.text)}</div>` : '';
  return `<details class="card" id="mq-card" ${mq.open ? 'open' : ''}><summary><h3 style="display:inline">My quad: ${esc(d.name)}</h3> <span class="muted small-text">${esc(summary)}</span></summary>
    <p class="muted small-text">Your own rules for your quad. They protect only this install of the app. A new install starts with nothing locked. Saved in Documents\\OmniQuad Hub\\my-quad.json.</p>
    <table class="kv tunekv">
      <tr><td>Name</td><td><input id="mq-name" value="${esc(d.name)}" maxlength="40"></td></tr>
      <tr><td>Board<div class="muted small-text">Warns if you connect a different board. Blank = any.</div></td><td><input id="mq-board" value="${esc(d.board)}" placeholder="e.g. SPEEDYBEEF405V4"> ${mq.board ? `<button class="small" id="mq-useboard">Use connected (${esc(mq.board)})</button>` : ''}</td></tr>
      <tr><td>Locked settings<div class="muted small-text">The app, presets, restores and Claude never change these.</div></td><td>
        ${locks.map((n) => `<label class="opt"><input type="checkbox" data-mqlock="${esc(n)}" ${d.protectedSettings.includes(n) ? 'checked' : ''}> <code>${esc(n)}</code> <span class="muted small-text">${esc(why(n))}</span></label>`).join('')}
        <div class="row"><input id="mq-addlock" placeholder="another setting name, e.g. vtx_band"> <button class="small" id="mq-addlock-btn">Lock it</button></div></td></tr>
      <tr><td>Locked switches<div class="muted small-text">Modes on these AUX channels can't be changed (e.g. camera control).</div></td><td>
        ${d.protectedAux.map((a, i) => `<div class="row"><select data-mqaux="${i}">${auxOpts(a.channel)}</select> <input data-mqauxlabel="${i}" value="${esc(a.label)}" maxlength="30"> <button class="small" data-mqauxdel="${i}">Unlock</button></div>`).join('') || '<p class="muted small-text">None.</p>'}
        <button class="small" id="mq-auxadd">Lock a switch</button></td></tr>
      <tr><td>PID profile names<div class="muted small-text">Shown next to the profile number, e.g. 6S, 4S, Freestyle. If a name says a cell count (6S), the app warns when that battery is in and another profile is active.</div></td><td>
        ${[0, 1, 2, 3].map((i) => `<div class="row">Profile ${i} <input data-mqpid="${i}" value="${esc(d.pidProfiles[String(i)] ?? '')}" maxlength="20" placeholder="(no name)"> <label class="small-text"><input type="radio" name="mq-main" value="${i}" ${d.mainPidProfile === i ? 'checked' : ''}> main</label></div>`).join('')}</td></tr>
      <tr><td>Motor direction</td><td><label><input type="checkbox" id="mq-dir" ${d.lockMotorDirection ? 'checked' : ''}> Lock motor direction on the ESC tab and in ESC restores</label></td></tr>
      <tr><td>About you, for Claude<div class="muted small-text">Experience, flying style, radio, where you buy parts. Claude reads this with every question.</div></td><td><textarea id="mq-notes" rows="3" maxlength="800" class="grow">${esc(d.pilotNotes)}</textarea></td></tr>
      <tr><td>Parts on the quad</td><td>${d.parts.length} part${d.parts.length === 1 ? '' : 's'}. Change them on the <a href="#" data-go="build">Build & Parts</a> tab.</td></tr>
    </table>
    ${msg}
    <p><button id="mq-save" class="primary">Save My quad</button> <button id="mq-undo">Undo edits</button></p></details>`;
}

function readMyQuad(): QuadProfileR {
  const d = JSON.parse(JSON.stringify(mq.draft!)) as QuadProfileR;
  const v = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value;
  d.name = v('mq-name') ?? d.name;
  d.board = (v('mq-board') ?? d.board).trim().toUpperCase();
  d.protectedSettings = Array.from(document.querySelectorAll<HTMLInputElement>('[data-mqlock]')).filter((c) => c.checked).map((c) => c.dataset.mqlock!);
  d.protectedAux = d.protectedAux.map((a, i) => ({
    channel: Number((document.querySelector(`[data-mqaux="${i}"]`) as HTMLSelectElement | null)?.value ?? a.channel),
    label: (document.querySelector(`[data-mqauxlabel="${i}"]`) as HTMLInputElement | null)?.value ?? a.label,
  }));
  const pids: Record<string, string> = {};
  document.querySelectorAll<HTMLInputElement>('[data-mqpid]').forEach((el) => { if (el.value.trim()) pids[el.dataset.mqpid!] = el.value.trim(); });
  d.pidProfiles = pids;
  d.mainPidProfile = Number((document.querySelector('input[name="mq-main"]:checked') as HTMLInputElement | null)?.value ?? d.mainPidProfile);
  d.lockMotorDirection = (document.getElementById('mq-dir') as HTMLInputElement | null)?.checked ?? d.lockMotorDirection;
  d.pilotNotes = v('mq-notes') ?? d.pilotNotes;
  return d;
}

function wireMyQuad() {
  document.getElementById('claude-on')?.addEventListener('click', () => setClaudeOn(true));
  document.getElementById('claude-off')?.addEventListener('click', () => setClaudeOn(false));
  if (!document.getElementById('mq-card')) return;
  const keep = () => { mq.draft = readMyQuad(); };
  document.getElementById('mq-card')?.addEventListener('toggle', (e) => { mq.open = (e.target as HTMLDetailsElement).open; });
  document.getElementById('mq-useboard')?.addEventListener('click', () => { keep(); mq.draft!.board = mq.board ?? ''; render(); });
  document.getElementById('mq-addlock-btn')?.addEventListener('click', () => {
    keep();
    const n = (document.getElementById('mq-addlock') as HTMLInputElement).value.trim().toLowerCase();
    if (n && !mq.draft!.protectedSettings.includes(n)) mq.draft!.protectedSettings.push(n);
    render();
  });
  document.getElementById('mq-auxadd')?.addEventListener('click', () => {
    keep();
    const free = Array.from({ length: 12 }, (_, i) => i).find((i) => !mq.draft!.protectedAux.some((a) => a.channel === i)) ?? 0;
    mq.draft!.protectedAux.push({ channel: free, label: 'camera control' });
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-mqauxdel]').forEach((b) => b.addEventListener('click', () => { keep(); mq.draft!.protectedAux.splice(Number(b.dataset.mqauxdel), 1); render(); }));
  document.getElementById('mq-undo')?.addEventListener('click', () => { mq.draft = undefined; mq.msg = undefined; render(); });
  document.getElementById('mq-save')?.addEventListener('click', async () => {
    keep();
    const before = myQuad;
    const removed = [...(before?.protectedSettings ?? []).filter((n) => !mq.draft!.protectedSettings.includes(n)), ...(before?.protectedAux ?? []).filter((a) => !mq.draft!.protectedAux.some((x) => x.channel === a.channel)).map((a) => `AUX${a.channel + 1} ${a.label}`)];
    if (removed.length && !confirm(`Unlock ${removed.join(', ')}?\n\nThe app, presets, restores and Claude will then be able to change ${removed.length === 1 ? 'it' : 'them'}.`)) return;
    try {
      myQuad = await window.omni.profileSave(mq.draft!);
      mq.draft = undefined;
      mq.msg = { kind: 'ok', text: 'Saved. Your locks apply right away.' };
    } catch (e) {
      mq.msg = { kind: 'stop', text: String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') };
    }
    render();
  });
}

let restoreBusy = false;
let restoreMsg: { kind: 'ok' | 'warn' | 'stop'; html: string } | undefined;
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
    ? list.map((b) => `<tr><td>${when(b.at)}</td><td>${b.automatic ? (/_before-(flash|restore)/.test(b.name) ? 'Before flash/restore' : 'On connect') : 'Imported'}</td><td class="muted">${kb(b.size)}</td><td><button class="small" data-view="${esc(b.name)}">View</button> <button class="small" data-restore="${esc(b.name)}" ${state.mode === 'betaflight' && !state.unsaved && !restoreBusy ? '' : 'disabled'}>Restore to quad…</button></td></tr>`).join('')
    : '<tr><td class="muted">No backups yet. One is saved every time you connect.</td></tr>';
  return `<h2>Backups</h2>
    <p class="muted">Every connect saves a full <code>diff all</code>. Compare any two to see exactly what changed, in plain words.</p>
    ${importReport()}
    <div class="card"><h3>What changed?</h3>
      ${list.length < 2 ? '<p class="muted">You need at least two backups to compare.</p>' : `
      <div class="row">Older <select id="cmp-older">${opts(compareSel.older)}</select> Newer <select id="cmp-newer">${opts(compareSel.newer)}</select> <button id="cmp-go">Compare</button></div>`}
      ${cmp}</div>
    ${viewing ? `<div class="card"><h3>${esc(viewing.name)}</h3><pre class="cli-out small-pre">${esc(viewing.text)}</pre><button id="view-close">Close</button></div>` : ''}
    ${restoreMsg ? `<div class="problem ${restoreMsg.kind === 'ok' ? 'info' : restoreMsg.kind}">${restoreMsg.html}${state.unsaved && state.mode === 'betaflight' && !restoreBusy ? '<div class="row"><button id="cfg-save" class="primary">Save to FC</button></div>' : ''}</div>` : ''}
    <div class="card"><h3>Saved backups</h3><p class="muted small-text">"Restore to quad" works like Configurator's restore: the FC goes back to defaults and gets the backup's settings, <b>without saving</b>. Check the tabs, then Save, or disconnect to throw it away. Settings and switches locked in your My quad profile always stay as they are now. Connect in Betaflight mode to use it.</p><table class="list">${rows}</table>
      <p><button id="import-btn">Import backups or logs…</button> <button id="open-backups">Open backups folder</button></p></div>`;
}

const KIND_LABEL: Record<string, string> = { connect: 'Connected', disconnect: 'Disconnected', backup: 'Backup', change: 'Change', save: 'Saved', esc: 'ESC', import: 'Import', note: 'Note', problem: 'Problem', log: 'Log' };

async function journalTab(): Promise<string> {
  const entries = await window.omni.journal();
  const rows = entries.length
    ? entries.slice(0, 300).map((e) => `<tr class="j-${esc(e.kind)}"><td class="muted nowrap">${when(e.at)}</td><td><span class="tag">${esc(KIND_LABEL[e.kind] ?? e.kind)}</span></td><td>${esc(e.text)}${e.file ? ` <span class="muted">(${esc(e.file)})</span>` : ''}</td></tr>`).join('')
    : '<tr><td class="muted">Nothing yet. Connecting, changes, saves and imports are noted here automatically.</td></tr>';
  return `<h2>Journal</h2>
    <div class="card"><h3>Add a note</h3><p class="muted">Flights, crashes, how it felt, new props… anything you want to remember next to your changes.</p>
      <div class="row"><input id="note-text" class="grow" placeholder="e.g. Flew 3 packs, roll feels a bit soft on fast turns"><button id="note-add">Add</button></div></div>
    <div class="card"><h3>Report a problem</h3><p class="muted">Makes one text file with your description, the app version, recent errors, this journal and your latest backup, then shows it in its folder so you can send it. Your Claude API key is never included.</p>
      <div class="row"><input id="bug-text" class="grow" placeholder="What went wrong? e.g. Apply on the Ports tab did nothing"><button id="bug-make">Make bug report</button></div>${bugMsg ? `<p class="small-text">${esc(bugMsg)}</p>` : ''}</div>
    <div class="card"><h3>History</h3><table class="list">${rows}</table></div>`;
}
let bugMsg = '';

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
  if (!pa.fields) pa.fields = await window.omni.partFields();
  if (!pa.status) pa.status = await window.omni.catalogStatus().catch(() => undefined);
  const ownedRows = owned.map((p) => partRow(p).replace(/<\/tr>$/, `<td class="nowrap">${partButtons(p)}</td></tr>`)).join('');
  return `<h2>Build & Parts</h2>
    <p class="muted">Your quad's parts and how they'd fit other frames. Prices are typical, not live. See it in 3D and try other parts on the <a href="#" data-go="build3d">3D Build</a> tab.</p>
    <div class="card"><h3>Your quad now</h3>${owned.length ? `<table class="list parts">${ownedRows}</table>${totals}` : '<p class="muted">No parts on your quad yet. Tick "On my quad" in the parts catalog below, or add your own.</p>'}</div>
    ${addPartCard()}
    ${catalogCard(v.lib.parts)}
    ${frames.length ? `<h2 class="sub">Frame upgrade candidates</h2>${frameCards}` : ''}
    ${hardware.length ? `<div class="card"><h3>Handy extras</h3><table class="list parts">${hardware.map((p) => partRow(p).replace('</td></tr>', `</td><td>${linksHtml(p)}</td></tr>`)).join('')}</table></div>` : ''}`;
}

// ---- Parts: add form, Claude reader, catalog browser ----
const pa: {
  fields?: { fields: Record<string, PartFieldR[]>; labels: Record<string, string> };
  status?: CatalogStatusR;
  form: PartFormR;
  editId?: string;
  onQuad: boolean;
  open: boolean;
  url: string;
  text: string;
  busy?: boolean;
  msg?: { kind: 'ok' | 'stop' | 'info'; text: string };
  browse: string;
  q: string;
  catMsg?: string;
} = { form: { category: 'motor', brand: '', model: '', specs: {} }, onQuad: true, open: false, url: '', text: '', browse: 'motor', q: '' };

function partButtons(p: Part): string {
  return `<button class="small" data-pedit="${esc(p.id)}">Edit</button> <button class="small" data-poff="${esc(p.id)}">Remove from my quad</button>${p.mine ? ` <button class="small" data-pshare="${esc(p.id)}" title="Opens a pre-filled GitHub issue so the part can be added to the shared catalog for everyone">Share</button>` : ''}`;
}

function addPartCard(): string {
  const F = pa.fields;
  if (!F) return '';
  const f = pa.form;
  const fields = F.fields[f.category] ?? [];
  const inp = (id: string, val: string | undefined, ph = '', cls = '') => `<input id="${id}" class="${cls}" value="${esc(val ?? '')}" placeholder="${esc(ph)}">`;
  const specRows = specInputs(fields, f.specs, f.extra ?? {}, 'p');
  const msg = pa.msg ? `<div class="${pa.msg.kind === 'ok' ? 'ok' : pa.msg.kind === 'info' ? 'problem info' : 'problem stop'}">${esc(pa.msg.text)}</div>` : '';
  return `<details class="card" id="pa-card" ${pa.open ? 'open' : ''}><summary><h3 style="display:inline">${pa.editId ? 'Edit part' : 'Add a part'}</h3> <span class="muted small-text">from a link, pasted specs, or by hand</span></summary>
    ${claudeOn() ? `<div class="card inner"><h4>Let Claude read the specs</h4>
      <p class="muted small-text">Paste a product link, or copy the listing text (title, specs table) and paste it here. Store pages like Amazon often block apps from reading them, so pasted text is the surest way. Claude only fills in numbers it can see; you check them before saving. Uses your Claude key (a few cents).</p>
      <div class="row">${inp('pa-url', pa.url, 'https://… product page', 'grow')}</div>
      <textarea id="pa-text" rows="4" class="grow" placeholder="…or paste the listing text here">${esc(pa.text)}</textarea>
      <p><button id="pa-read" ${pa.busy ? 'disabled' : ''}>${pa.busy ? 'Reading…' : 'Read specs with Claude'}</button></p></div>` : '<p class="muted small-text">Tip: turn on the Claude panel (Home tab) and Claude can fill this in from a product link or pasted listing.</p>'}
    <table class="kv tunekv">
      <tr><td>Part type</td><td><select id="pa-cat">${Object.entries(F.labels).map(([k, l]) => `<option value="${k}" ${k === f.category ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td></tr>
      <tr><td>Brand</td><td>${inp('pa-brand', f.brand, 'e.g. T-Motor')}</td></tr>
      <tr><td>Model</td><td>${inp('pa-model', f.model, 'e.g. F60 Pro V 1950KV')}</td></tr>
      <tr><td>Weight <span class="muted">(g, one piece)</span></td><td>${inp('pa-weight', f.weightG, 'leave blank if not known')}</td></tr>
      ${specRows}
      <tr><td>Buy link</td><td>${inp('pa-link', f.link, 'https://…')}</td></tr>
      <tr><td>Price <span class="muted">(USD)</span></td><td>${inp('pa-price', f.priceUsd)}</td></tr>
      <tr><td>Notes</td><td>${inp('pa-notes', f.notes, '', 'grow')}</td></tr>
      <tr><td>Where the numbers came from</td><td>${inp('pa-source', f.source, 'maker page, listing, my scale…', 'grow')}</td></tr>
    </table>
    <label class="small-text"><input type="checkbox" id="pa-onquad" ${pa.onQuad ? 'checked' : ''}> On my quad</label>
    ${msg}
    <p><button id="pa-save" class="primary" ${pa.busy ? 'disabled' : ''}>${pa.editId ? 'Save changes' : 'Save part'}</button> <button id="pa-clear">Clear</button>
      <span class="muted small-text">Blank fields stay blank: the app never guesses numbers. Saved in Documents\\OmniQuad Hub\\user-parts.json, so catalog updates never erase it.</span></p></details>`;
}

function catalogCard(all: Part[]): string {
  const F = pa.fields;
  const st = pa.status;
  const words = pa.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all
    .filter((p) => (!pa.browse || p.category === pa.browse) && words.every((w) => `${p.brand} ${p.model}`.toLowerCase().includes(w)))
    .sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`));
  const specs = (p: Part) => Object.entries(p.specs).slice(0, 5).map(([k, v]) => `${esc(k)} ${esc(Array.isArray(v) ? v.join('/') : String(v))}`).join(' · ');
  const rows = list
    .map((p) => `<tr><td><b>${esc(p.brand)} ${esc(p.model)}</b>${p.mine ? ' <span class="tag">yours</span>' : ''}${p.verified ? ' <span class="tag good">checked</span>' : ''}<div class="muted small-text">${specs(p)}</div></td>
      <td class="nowrap"><label class="small-text"><input type="checkbox" data-ponquad="${esc(p.id)}" ${p.owned ? 'checked' : ''}> On my quad</label></td>
      <td class="nowrap"><button class="small" data-pedit="${esc(p.id)}">${p.mine ? 'Edit' : 'Edit a copy'}</button>${p.mine ? ` <button class="small" data-pshare="${esc(p.id)}">Share</button> <button class="small" data-pdel="${esc(p.id)}">Delete</button>` : ''} ${linksHtml(p)}</td></tr>`)
    .join('');
  const when2 = st?.lastCheck ? when(st.lastCheck) : 'not yet';
  return `<div class="card"><h3>Parts catalog</h3>
    <p class="muted small-text">The shared list of parts${st ? `: version ${st.version}, ${st.count} parts, ${st.from === 'downloaded' ? 'downloaded' : 'came with the app'}` : ''}. Last check ${esc(when2)}${st?.lastResult ? `: ${esc(st.lastResult)}` : ''}${pa.catMsg ? ` ${esc(pa.catMsg)}` : ''}</p>
    <div class="row">Check for new parts <select id="cat-mode">${[['startup', 'when the app starts'], ['daily', 'once a day'], ['off', 'never (only when I click)']].map(([v, l]) => `<option value="${v}" ${st?.mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="small" id="cat-check" ${st?.checking ? 'disabled' : ''}>Check now</button>
      <span class="muted small-text">Runs in the background; only changed part types download.</span></div>
    <div class="row"><select id="cat-browse">${F ? Object.entries(F.labels).map(([k, l]) => `<option value="${k}" ${k === pa.browse ? 'selected' : ''}>${esc(l)} (${all.filter((p) => p.category === k).length})</option>`).join('') : ''}</select>
      <input id="cat-q" class="grow" value="${esc(pa.q)}" placeholder="Search brand or model"></div>
    <table class="list parts">${rows || '<tr><td class="muted">Nothing here yet. Add it with "Add a part" above, then Share it so others get it too.</td></tr>'}</table></div>`;
}

/** Readable label for a spec key: "maxCurrentA" -> "Max current (A)". Same rule as the core's specLabel. */
function specLabelR(key: string): string {
  const units: Array<[RegExp, string]> = [[/Mm$/, 'mm'], [/In$/, 'in'], [/G$/, 'g'], [/Mah$/, 'mAh'], [/Mw$/, 'mW'], [/Deg$/, '°'], [/Mohm$/, 'mΩ'], [/Hz$/, 'Hz'], [/V$/, 'V'], [/A$/, 'A']];
  let unit = '';
  let k = key;
  for (const [re, u] of units) if (re.test(k) && k.length > 2) { unit = u; k = k.replace(re, ''); break; }
  const words = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}${unit ? ` (${unit})` : ''}`;
}

/**
 * Rows for every spec of a part: the main fields for its type, then all its other specs
 * (kept, editable, removable), then an empty row to add your own. `a` prefixes the data attributes.
 */
function specInputs(fields: PartFieldR[], specs: Record<string, string>, extra: Record<string, string>, a: string): string {
  const main = fields
    .map((fd) => `<tr><td>${esc(fd.label)}${fd.unit ? ` <span class="muted">(${esc(fd.unit)})</span>` : ''}</td><td>${
      fd.type === 'bool'
        ? `<select data-${a}spec="${fd.key}"><option value="">not known</option><option value="yes" ${specs[fd.key] === 'yes' ? 'selected' : ''}>yes</option><option value="no" ${specs[fd.key] === 'no' ? 'selected' : ''}>no</option></select>`
        : `<input data-${a}spec="${fd.key}" value="${esc(specs[fd.key] ?? '')}" placeholder="${esc(fd.hint ?? '')}" ${fd.type === 'number' ? 'inputmode="decimal"' : ''}>`
    }</td></tr>`)
    .join('');
  const other = Object.entries(extra)
    .map(([k, v]) => `<tr class="xspec"><td>${esc(specLabelR(k))}<input type="hidden" data-${a}xk value="${esc(k)}"></td><td><input data-${a}xv value="${esc(v)}"> <button class="small" data-${a}xdel title="Remove this spec">✕</button></td></tr>`)
    .join('');
  const add = `<tr class="xspec add"><td><input data-${a}xk placeholder="Add a spec, e.g. input voltage V"></td><td><input data-${a}xv placeholder="value, e.g. 7-26"></td></tr>`;
  return `${main}${other ? `<tr><td colspan="2" class="muted small-text">Other specs</td></tr>${other}` : ''}${add}`;
}

/** Other specs from the editor rows (blank values left out, so clearing a value removes it). */
function readExtraSpecs(a: string, root: ParentNode): Record<string, string> {
  const out: Record<string, string> = {};
  root.querySelectorAll<HTMLTableRowElement>('tr.xspec').forEach((tr) => {
    const k = tr.querySelector<HTMLInputElement>(`[data-${a}xk]`)?.value.trim();
    const v = tr.querySelector<HTMLInputElement>(`[data-${a}xv]`)?.value.trim();
    if (k && v) out[k] = v;
  });
  return out;
}

function readPartForm(): PartFormR {
  const v = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
  const specs: Record<string, string> = {};
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-pspec]').forEach((el) => { if (el.value.trim()) specs[el.dataset.pspec!] = el.value.trim(); });
  return { category: v('pa-cat') || pa.form.category, brand: v('pa-brand'), model: v('pa-model'), weightG: v('pa-weight'), specs, extra: readExtraSpecs('p', document), link: v('pa-link'), priceUsd: v('pa-price'), notes: v('pa-notes'), source: v('pa-source') };
}

function wireParts() {
  if (!document.getElementById('pa-card') && !document.getElementById('cat-mode')) return;
  const keep = () => { if (document.getElementById('pa-brand')) pa.form = readPartForm(); pa.url = (document.getElementById('pa-url') as HTMLInputElement | null)?.value ?? pa.url; pa.text = (document.getElementById('pa-text') as HTMLTextAreaElement | null)?.value ?? pa.text; };
  document.getElementById('pa-card')?.addEventListener('toggle', (e) => { pa.open = (e.target as HTMLDetailsElement).open; });
  document.getElementById('pa-cat')?.addEventListener('change', () => { keep(); pa.form.specs = {}; render(); });
  document.querySelectorAll<HTMLElement>('[data-pxdel]').forEach((b) => b.addEventListener('click', () => { b.closest('tr')?.remove(); keep(); render(); }));
  document.getElementById('pa-onquad')?.addEventListener('change', (e) => { pa.onQuad = (e.target as HTMLInputElement).checked; });
  document.getElementById('pa-clear')?.addEventListener('click', () => { pa.form = { category: pa.form.category, brand: '', model: '', specs: {} }; pa.editId = undefined; pa.msg = undefined; pa.url = ''; pa.text = ''; render(); });
  document.getElementById('pa-read')?.addEventListener('click', async () => {
    keep();
    pa.busy = true;
    pa.msg = { kind: 'info', text: 'Claude is reading the specs…' };
    render();
    try {
      const r = await window.omni.partExtract({ url: pa.url || undefined, text: pa.text || undefined });
      if (r.form) {
        pa.form = r.form;
        pa.editId = undefined;
      }
      pa.msg = { kind: r.form ? 'info' : 'stop', text: `${r.message}${r.costUsd ? ` (cost $${r.costUsd.toFixed(3)})` : ''}` };
    } catch (e) {
      pa.msg = { kind: 'stop', text: String((e as Error)?.message ?? e) };
    }
    pa.busy = false;
    pa.open = true;
    render();
  });
  document.getElementById('pa-save')?.addEventListener('click', async () => {
    keep();
    const r = await window.omni.partSaveForm(pa.form, pa.editId, pa.onQuad);
    if (!r.part) {
      pa.msg = { kind: 'stop', text: r.errors.join(' ') };
    } else {
      pa.msg = { kind: 'ok', text: `Saved ${r.part.brand} ${r.part.model}${pa.onQuad ? ' and put it on your quad' : ''}. Press Share next to it to send it to the shared catalog.` };
      pa.form = { category: pa.form.category, brand: '', model: '', specs: {} };
      pa.editId = undefined;
      pa.url = '';
      pa.text = '';
      pa.browse = r.part.category;
      myQuad = (await window.omni.profileGet()).profile;
    }
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-pedit]').forEach((b) => b.addEventListener('click', async () => {
    const f = await window.omni.partForm(b.dataset.pedit!);
    if (!f) return;
    pa.form = f;
    pa.editId = b.dataset.pedit!;
    pa.onQuad = !!myQuad?.parts.includes(pa.editId);
    pa.open = true;
    pa.msg = { kind: 'info', text: 'Editing. Saving keeps your version in your own parts list (a catalog part is kept as your own copy).' };
    render();
    document.getElementById('pa-card')?.scrollIntoView();
  }));
  const onQuad = async (id: string, on: boolean) => {
    await window.omni.partSetOnQuad(id, on);
    myQuad = (await window.omni.profileGet()).profile;
    render();
  };
  document.querySelectorAll<HTMLElement>('[data-poff]').forEach((b) => b.addEventListener('click', () => onQuad(b.dataset.poff!, false)));
  document.querySelectorAll<HTMLInputElement>('[data-ponquad]').forEach((c) => c.addEventListener('change', () => onQuad(c.dataset.ponquad!, c.checked)));
  document.querySelectorAll<HTMLElement>('[data-pshare]').forEach((b) => b.addEventListener('click', () => window.omni.partShare(b.dataset.pshare!)));
  document.querySelectorAll<HTMLElement>('[data-pdel]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this part from your own parts list?')) return;
    await window.omni.partRemove(b.dataset.pdel!);
    myQuad = (await window.omni.profileGet()).profile;
    render();
  }));
  document.getElementById('cat-browse')?.addEventListener('change', (e) => { pa.browse = (e.target as HTMLSelectElement).value; render(); });
  document.getElementById('cat-q')?.addEventListener('change', (e) => { pa.q = (e.target as HTMLInputElement).value; render(); });
  document.getElementById('cat-mode')?.addEventListener('change', async (e) => { pa.status = await window.omni.catalogSetMode((e.target as HTMLSelectElement).value); render(); });
  document.getElementById('cat-check')?.addEventListener('click', async () => {
    pa.catMsg = 'Checking…';
    render();
    const r = await window.omni.catalogCheck().catch((err) => ({ ok: false, message: String(err?.message ?? err), downloaded: 0, status: pa.status! }));
    pa.status = r.status;
    pa.catMsg = r.message;
    render();
  });
}

// ---------------- Presets (like Configurator's Presets tab) ----------------

const pr: { index?: PresetEntry[]; indexNote?: string; q: string; cat: string; fw: string; loaded?: LoadedPreset; chosen: Set<number>; preview?: { lines: string[]; checks: Array<{ line: string; ok: boolean; needsConfirm: boolean; reason?: string }> }; msg?: { kind: 'ok' | 'stop'; text: string }; mine?: Array<{ name: string; preset: PresetData }>; error?: string; wiring?: boolean } = { q: '', cat: 'TUNE', fw: '4.5', chosen: new Set() };
const PRESET_CATS = ['TUNE', 'FILTERS', 'RATES', 'RC_LINK', 'VTX', 'OSD', 'OTHER', 'LEDS', 'MODES', 'BNF'];

function presetMatches(): PresetEntry[] {
  const words = pr.q.toLowerCase().split(/\s+/).filter(Boolean);
  return (pr.index ?? [])
    .filter((p) => (!pr.fw || p.firmware_version.includes(pr.fw)) && (!pr.cat || p.category === pr.cat))
    .filter((p) => words.every((w) => `${p.title} ${p.author} ${p.keywords.join(' ')}`.toLowerCase().includes(w)))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.title.localeCompare(b.title));
}

async function presetsTab(): Promise<string> {
  if (!pr.index && !pr.error) {
    try {
      const r = await window.omni.presetIndex();
      pr.index = r.presets;
      pr.indexNote = r.offline ? 'Offline: showing the presets list saved last time.' : '';
    } catch (e) {
      pr.error = String((e as Error)?.message ?? e);
    }
  }
  if (!pr.mine) pr.mine = await window.omni.presetsMine().catch(() => []);
  const list = presetMatches().slice(0, 80);
  const rows = list.length
    ? list.map((p) => `<tr${pr.loaded?.path === p.fullPath ? ' class="changed"' : ''}><td>${esc(p.title)}</td><td class="muted small-text">${esc(p.author)}</td><td class="small-text">${esc(p.status)}</td><td><button class="small" data-preset="${esc(p.fullPath)}">Open</button></td></tr>`).join('')
    : `<tr><td class="muted">${pr.error ? esc(pr.error) : 'No presets match.'}</td></tr>`;
  const mine = pr.mine.length
    ? pr.mine.map((m) => `<tr${pr.loaded?.path === m.name ? ' class="changed"' : ''}><td>${esc(m.preset.title)}</td><td class="muted small-text">${esc(m.name)}</td><td><button class="small" data-mypreset="${esc(m.name)}">Open</button></td></tr>`).join('')
    : '<tr><td class="muted">None yet. Save one below.</td></tr>';
  return `<h2>Presets</h2>
    <p class="muted">The same presets as Betaflight Configurator, straight from Betaflight's presets list. Your locked settings are always skipped, switches and ports are never changed, and nothing is saved until you press Save.</p>
    ${pr.msg ? `<div class="${pr.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(pr.msg.text)}</div>` : ''}
    ${presetDetailHtml()}
    <div class="card"><h3>Find a preset</h3>
      <div class="row"><input id="pr-q" class="grow" placeholder="Search, e.g. 5 inch freestyle, ELRS, Chris Rosser" value="${esc(pr.q)}">
      <select id="pr-cat"><option value="">All kinds</option>${PRESET_CATS.map((c) => `<option ${c === pr.cat ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select id="pr-fw"><option value="4.5" ${pr.fw === '4.5' ? 'selected' : ''}>For 4.5 (yours)</option><option value="" ${pr.fw === '' ? 'selected' : ''}>All versions</option></select></div>
      ${pr.indexNote ? `<p class="muted small-text">${esc(pr.indexNote)}</p>` : ''}
      <table class="list">${rows}</table>${list.length === 80 ? '<p class="muted small-text">Showing the first 80. Search to narrow it down.</p>' : ''}</div>
    <div class="card"><h3>My presets</h3><table class="list">${mine}</table>
      <details><summary>Save a new preset of my own</summary>
        <p class="muted small-text">Paste CLI lines (for example from a tune you like). It is saved in Betaflight's preset format in Documents\\OmniQuad Hub\\presets.</p>
        <div class="row"><input id="my-title" class="grow" placeholder="Name, e.g. 6S freestyle tune"></div>
        <div class="row"><input id="my-desc" class="grow" placeholder="Notes, e.g. From LOG00007, sharper than stock"></div>
        <textarea id="my-lines" rows="6" class="grow mono" placeholder="set simplified_d_gain = 115"></textarea>
        <p><button id="my-save">Save my preset</button></p></details></div>`;
}

function presetDetailHtml(): string {
  const l = pr.loaded;
  if (!l) return '';
  const p = l.preset;
  const groups: string[] = [];
  const opts = p.options.map((o, i) => {
    const head = o.group && !groups.includes(o.group) ? (groups.push(o.group), `<div class="muted small-text" style="margin-top:6px">${esc(o.group)}</div>`) : '';
    return `${head}<label class="opt"><input type="checkbox" data-propt="${i}" ${pr.chosen.has(i) ? 'checked' : ''}> ${esc(o.name)}</label>`;
  }).join('');
  const checks = pr.preview?.checks ?? [];
  const wiringLine = (l: string) => /^(aux|serial|resource|timer|dma|mmix|smix)\b/i.test(l);
  const hasWiring = checks.some((c) => c.ok && wiringLine(c.line));
  const bad = checks.filter((c) => !c.ok || (!pr.wiring && wiringLine(c.line)));
  const lines = checks.map((c) => {
    const skip = !c.ok || (!pr.wiring && wiringLine(c.line));
    return `<div class="${skip ? 'deny' : ''}">${esc(c.line)}${skip ? ` <span class="small-text">(skipped${c.reason ? `: ${esc(c.reason)}` : ': switch, port and wiring lines are off (tick the box below to include them)'})</span>` : ''}</div>`;
  }).join('');
  const connected = state.mode === 'betaflight';
  return `<div class="card"><h3>${esc(p.title)}</h3>
    <p class="muted small-text">${esc([p.category, p.author, p.status, p.firmware.length ? `Betaflight ${p.firmware.join(', ')}` : ''].filter(Boolean).join(' · '))}</p>
    ${p.warnings.filter(Boolean).map((w) => `<div class="problem">${esc(w)}</div>`).join('')}
    ${p.description.filter(Boolean).length ? `<details><summary>About this preset</summary><p class="small-text">${p.description.filter(Boolean).map(esc).join('<br>')}</p></details>` : ''}
    ${opts ? `<h4>Options</h4>${opts}` : ''}
    <h4>What it will send (${checks.length - bad.length} lines${bad.length ? `, ${bad.length} skipped` : ''})</h4>
    <div class="cli-out preset-lines">${lines || '<span class="muted">Nothing.</span>'}</div>
    ${hasWiring ? `<label class="small-text"><input type="checkbox" id="pr-wiring" ${pr.wiring ? 'checked' : ''}> Also apply switch, port and wiring lines (aux, serial, resource...). Only for a preset made for your exact board and radio setup.${lockedAuxText() ? ` Your locked switches (${esc(lockedAuxText())}) stay protected.` : ''}</label>` : ''}
    <p><button id="pr-apply" class="primary" ${connected && checks.length - bad.length ? '' : 'disabled'}>Apply preset (not saved)</button>
      <button id="pr-close">Close</button>
      <span class="muted small-text">${connected ? 'After Apply, check the tabs, then Save on the PID Tuning tab or type save in the CLI. Want to undo? Disconnect without saving.' : 'Connect in Betaflight mode (or Practice) to apply.'}</span></p></div>`;
}

async function refreshPresetPreview() {
  pr.preview = await window.omni.presetPreview([...pr.chosen]);
}

let presetTyping = false;
function wirePresets() {
  if (!document.getElementById('pr-q')) return;
  const q = document.getElementById('pr-q') as HTMLInputElement;
  let t: number | undefined;
  if (presetTyping) {
    q.focus();
    q.setSelectionRange(q.value.length, q.value.length);
    presetTyping = false;
  }
  q.addEventListener('input', () => {
    pr.q = q.value;
    presetTyping = true;
    clearTimeout(t);
    t = window.setTimeout(() => { render(); }, 300);
  });
  document.getElementById('pr-cat')?.addEventListener('change', (e) => { pr.cat = (e.target as HTMLSelectElement).value; render(); });
  document.getElementById('pr-fw')?.addEventListener('change', (e) => { pr.fw = (e.target as HTMLSelectElement).value; render(); });
  const open = async (load: () => Promise<LoadedPreset>) => {
    pr.msg = undefined;
    try {
      pr.loaded = await load();
      pr.chosen = new Set(pr.loaded.chosen);
      await refreshPresetPreview();
    } catch (e) {
      pr.msg = { kind: 'stop', text: String((e as Error)?.message ?? e) };
    }
    render();
    document.getElementById('content')?.scrollTo(0, 0);
  };
  document.querySelectorAll<HTMLElement>('[data-preset]').forEach((b) => b.addEventListener('click', () => open(() => window.omni.presetLoad(b.dataset.preset!))));
  document.querySelectorAll<HTMLElement>('[data-mypreset]').forEach((b) => b.addEventListener('click', () => open(() => window.omni.presetLoadMine(b.dataset.mypreset!))));
  document.querySelectorAll<HTMLInputElement>('[data-propt]').forEach((c) => c.addEventListener('change', async () => {
    const i = Number(c.dataset.propt);
    if (c.checked) {
      // Options in a group are pick-one, like Configurator.
      const g = pr.loaded?.preset.options[i]?.group;
      if (g) pr.loaded!.preset.options.forEach((o, j) => { if (o.group === g) pr.chosen.delete(j); });
      pr.chosen.add(i);
    } else pr.chosen.delete(i);
    await refreshPresetPreview();
    render();
  }));
  document.getElementById('pr-wiring')?.addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && !confirm('Include switch, port and wiring lines from this preset?\n\nThese can change which switch arms the quad and which port the receiver uses. Only do this for a preset made for your exact setup, and check the Modes, Ports and Receiver tabs before flying.')) {
      (e.target as HTMLInputElement).checked = false;
      return;
    }
    pr.wiring = on;
    render();
  });
  document.getElementById('pr-close')?.addEventListener('click', () => { pr.loaded = undefined; pr.preview = undefined; render(); });
  document.getElementById('pr-apply')?.addEventListener('click', async () => {
    const lines = (pr.preview?.checks ?? []).filter((c) => c.ok && (pr.wiring || !/^(aux|serial|resource|timer|dma|mmix|smix)\b/i.test(c.line))).map((c) => c.line);
    if (!confirm(`Apply "${pr.loaded?.preset.title}"? ${lines.length} lines will be sent to the ${state.practice ? 'practice quad' : 'quad'}. Nothing is saved until you press Save.`)) return;
    try {
      const r = await window.omni.presetApply(pr.loaded!.preset.title, lines, pr.wiring === true);
      state = r.state;
      pr.msg = r.errors.length
        ? { kind: 'stop', text: `Applied ${r.applied.length} lines. ${r.errors.join(' ')}` }
        : { kind: 'ok', text: `Applied ${r.applied.length} lines${r.skipped.length ? ` (${r.skipped.length} skipped)` : ''}. Not saved yet: check the PID Tuning and other tabs, then Save.` };
    } catch (e) {
      pr.msg = { kind: 'stop', text: String((e as Error)?.message ?? e) };
    }
    render();
  });
  document.getElementById('my-save')?.addEventListener('click', async () => {
    const title = (document.getElementById('my-title') as HTMLInputElement).value;
    const desc = (document.getElementById('my-desc') as HTMLInputElement).value;
    const lines = (document.getElementById('my-lines') as HTMLTextAreaElement).value.split(/\r?\n/);
    if (!lines.some((l) => l.trim())) return;
    const r = await window.omni.presetSaveMine(title, desc, lines);
    pr.mine = undefined;
    pr.msg = { kind: 'ok', text: `Saved your preset as ${r.name}.` };
    render();
  });
}

// ---------------- 3D Build viewer ----------------

declare const THREE: any;
const SLOT_LABEL: Record<string, string> = { frame: 'Frame', motor: 'Motors', prop: 'Props', stack: 'Stack', fc: 'Flight controller', esc: 'ESC', camera: 'Camera', vtx: 'VTX', antenna: 'VTX antenna', receiver: 'Receiver', battery: 'Battery' };
const v3: { ids?: string[]; view?: BuildView; yaw: number; pitch: number; dist?: number; picked?: string; pickedLabel?: string; edit?: { slot: string; id: string; form: PartFormR; msg?: string }; fields?: Record<string, PartFieldR[]> } = { yaw: -35, pitch: 28 };
let v3live: { renderer: any; raf: number; ro?: ResizeObserver } | undefined;

function stop3d() {
  if (!v3live) return;
  cancelAnimationFrame(v3live.raf);
  v3live.ro?.disconnect();
  v3live.renderer.dispose();
  v3live = undefined;
}

async function build3dTab(): Promise<string> {
  const view = await window.omni.buildModel(v3.ids);
  v3.view = view;
  const m = view.model;
  const ownedIds = new Set(view.parts.filter((p) => p.owned).map((p) => p.id));
  const isMine = view.chosen.every((id) => ownedIds.has(id));
  const slots = view.slots
    .map((c) => {
      const opts = view.parts.filter((p) => p.category === c);
      if (!opts.length) return '';
      const cur = view.chosen.find((id) => opts.some((p) => p.id === id)) ?? opts[0]?.id;
      const optHtml = opts.map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.brand)} ${esc(p.model)}${p.owned ? ' (yours)' : ''}</option>`).join('');
      const ed = v3.edit?.slot === c && v3.edit.id === cur ? v3.edit : undefined;
      const editor = ed && v3.fields
        ? `<tr class="v3-edit"><td colspan="2"><table class="kv tunekv v3-spec" data-v3form>
            <tr><td>Weight <span class="muted">(g, one piece)</span></td><td><input data-v3weight value="${esc(ed.form.weightG ?? '')}" inputmode="decimal"></td></tr>
            ${specInputs(v3.fields[ed.form.category] ?? [], ed.form.specs, ed.form.extra ?? {}, 'v')}</table>
            ${ed.msg ? `<div class="problem stop">${esc(ed.msg)}</div>` : ''}
            <p><button class="primary small" id="v3-save">Save specs</button> <button class="small" id="v3-cancel">Cancel</button>
            <span class="muted small-text">${view.parts.find((p) => p.id === cur)?.mine ? 'Saves your part.' : 'A catalog part is saved as your own copy, so catalog updates never undo your edit.'}</span></p></td></tr>`
        : '';
      return `<tr><td>${esc(SLOT_LABEL[c] ?? c)}</td><td class="v3-slot"><select data-slot="${esc(c)}"${opts.length < 2 ? ' disabled' : ''}>${optHtml}</select>${cur ? ` <button class="small" data-v3edit="${esc(c)}" data-id="${esc(cur)}" title="${ed ? 'Close the spec editor' : 'Edit this part\'s specs'}" aria-label="Edit specs">${ed ? '▴' : '✎'}</button>` : ''}</td></tr>${editor}`;
    })
    .join('');
  const icon = (l: string) => (l === 'ok' ? '✔' : l === 'no' ? '✖' : '?');
  const fits = m.fits.length ? `<ul class="fits">${m.fits.map((x) => `<li class="${x.level}">${icon(x.level)} ${esc(x.message)}</li>`).join('')}</ul>` : '';
  const picked = v3.picked ? view.parts.find((p) => p.id === v3.picked) : undefined;
  const pickedHtml = v3.pickedLabel
    ? `<div class="v3-picked"><b>${esc(v3.pickedLabel)}</b>${picked ? `${picked.weightG ? ` · ${picked.weightG} g` : ''}${picked.notes ? `<div class="muted small-text">${esc(picked.notes)}</div>` : ''}${picked.links?.length ? `<div>${linksHtml(picked)}</div>` : ''}` : ''}</div>`
    : `<div class="v3-picked muted small-text">Click a part to see what it is.</div>`;
  return `<h2>3D Build</h2>
    <p class="muted">Your quad drawn from the parts list. Swap a part to see how weight and fit change. This is a planning picture: sizes are close, not exact, and nothing here changes the quad.</p>
    <div class="v3-wrap">
      <div class="card v3-card"><div id="v3d" class="v3d"></div>
        <div class="row small-text"><span class="muted">Drag to turn · scroll to zoom</span>
          <button class="small" data-v3view="iso">3/4 view</button><button class="small" data-v3view="top">Top</button><button class="small" data-v3view="front">Front</button><button class="small" data-v3view="side">Side</button></div>
        ${pickedHtml}</div>
      <div class="card v3-side"><h3>Parts</h3><table class="kv">${slots}</table>
        <p>${isMine ? '<span class="muted small-text">Showing your quad as it is now.</span>' : '<button id="v3-reset" class="small">Back to my quad</button> <span class="muted small-text">Trying other parts.</span>'}</p>
        <h3>Stats</h3>${statsHtml(m.stats)}
        ${m.estimate ? `<details class="small-text muted"><summary>Which weights are typical, not measured</summary>${esc(m.estimate.guessed.join(', '))}</details>` : ''}
        ${fits ? `<h3>Fit check</h3>${fits}` : ''}
        ${m.notes.length ? `<h3>About this picture</h3><ul class="small-text muted">${m.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>`;
}

function statsHtml(stats: Stat3[]): string {
  if (!stats.length) return '<p class="muted small-text">Pick motors and a battery to see stats.</p>';
  const rows = stats.map((x) => `<tr class="${x.level ?? ''}" title="${esc(x.how)}"><td>${esc(x.label)}</td><td><b>${esc(x.value)}</b>${x.level === 'check' ? ' ⚠' : x.level === 'no' ? ' ✖' : ''}</td></tr><tr class="how"><td colspan="2">${esc(x.how)}</td></tr>`).join('');
  return `<table class="stats">${rows}</table><p class="muted small-text">~ means estimate. Your blackbox logs give the real numbers.</p>`;
}

function wire3d() {
  const host = document.getElementById('v3d');
  if (!host || !v3.view) return;
  document.querySelectorAll<HTMLSelectElement>('[data-slot]').forEach((sel) =>
    sel.addEventListener('change', () => {
      const keep = (v3.ids ?? v3.view!.chosen).filter((id) => v3.view!.parts.find((p) => p.id === id)?.category !== sel.dataset.slot);
      v3.ids = [...keep, sel.value];
      render();
    }),
  );
  document.querySelectorAll<HTMLElement>('[data-v3edit]').forEach((b) => b.addEventListener('click', async () => {
    if (v3.edit?.slot === b.dataset.v3edit) { v3.edit = undefined; return render(); }
    const id = b.dataset.id!;
    const [form, fields] = await Promise.all([window.omni.partForm(id), v3.fields ? Promise.resolve({ fields: v3.fields }) : window.omni.partFields()]);
    if (!form) return;
    v3.fields = fields.fields;
    v3.edit = { slot: b.dataset.v3edit!, id, form };
    render();
  }));
  const readV3 = (): PartFormR | undefined => {
    const box = document.querySelector('[data-v3form]');
    if (!box || !v3.edit) return undefined;
    const specs: Record<string, string> = {};
    box.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-vspec]').forEach((el) => { if (el.value.trim()) specs[el.dataset.vspec!] = el.value.trim(); });
    return { ...v3.edit.form, weightG: box.querySelector<HTMLInputElement>('[data-v3weight]')?.value ?? v3.edit.form.weightG, specs, extra: readExtraSpecs('v', box) };
  };
  document.querySelectorAll<HTMLElement>('[data-vxdel]').forEach((b) => b.addEventListener('click', () => {
    b.closest('tr')?.remove();
    const f = readV3();
    if (f && v3.edit) v3.edit.form = f;
    render();
  }));
  document.getElementById('v3-cancel')?.addEventListener('click', () => { v3.edit = undefined; render(); });
  document.getElementById('v3-save')?.addEventListener('click', async () => {
    const f = readV3();
    if (!f || !v3.edit) return;
    const owned = !!v3.view?.parts.find((p) => p.id === v3.edit!.id)?.owned;
    const r = await window.omni.partSaveForm(f, v3.edit.id, owned);
    if (!r.part) {
      v3.edit.form = f;
      v3.edit.msg = r.errors.join(' ');
    } else v3.edit = undefined; // stats and the model update from the saved part
    render();
  });
  document.getElementById('v3-reset')?.addEventListener('click', () => {
    v3.ids = undefined;
    v3.picked = undefined;
    v3.pickedLabel = undefined;
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-v3view]').forEach((b) =>
    b.addEventListener('click', () => {
      const v = b.dataset.v3view;
      [v3.yaw, v3.pitch] = v === 'top' ? [180, 89] : v === 'front' ? [0, 8] : v === 'side' ? [90, 8] : [-35, 28];
    }),
  );
  document.querySelectorAll<HTMLElement>('[data-link]').forEach((b) => b.addEventListener('click', () => window.omni.openLink(b.dataset.link!)));
  if (typeof THREE === 'undefined') {
    host.innerHTML = '<p class="muted">The 3D view could not start on this computer.</p>';
    return;
  }
  stop3d();
  const m = v3.view.model;
  const w = host.clientWidth || 600;
  const h = host.clientHeight || 480;
  let renderer: any;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    host.innerHTML = '<p class="muted">The 3D view needs graphics (WebGL), which is turned off or not available here.</p>';
    return;
  }
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(w, h);
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, w / h, 1, 5000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(200, 400, 250);
  scene.add(sun);
  const grid = new THREE.GridHelper(600, 24, 0x666666, 0x3a3a3a);
  grid.position.y = -1;
  scene.add(grid);
  const quad = new THREE.Group();
  const meshes: any[] = [];
  const geoms: Record<string, any> = {};
  for (const sh of m.shapes) {
    let g: any;
    if (sh.kind === 'box') g = new THREE.BoxGeometry(sh.size[0], sh.size[1], sh.size[2]);
    else {
      const key = `${sh.size[0]}:${sh.size[1]}:${sh.kind}`;
      g = geoms[key] ?? (geoms[key] = new THREE.CylinderGeometry(sh.size[0], sh.size[0], sh.size[1], sh.kind === 'disc' ? 48 : 24));
    }
    const mat = new THREE.MeshStandardMaterial({ color: sh.color, roughness: 0.6, metalness: sh.kind === 'cyl' ? 0.4 : 0.1, transparent: (sh.opacity ?? 1) < 1, opacity: sh.opacity ?? 1, depthWrite: (sh.opacity ?? 1) >= 0.5 });
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
    if (sh.rot) mesh.rotation.set((sh.rot[0] * Math.PI) / 180, (sh.rot[1] * Math.PI) / 180, (sh.rot[2] * Math.PI) / 180, 'XYZ');
    mesh.userData = { partId: sh.partId, label: sh.label, color: sh.color };
    if (v3.picked && sh.partId === v3.picked) mat.emissive = new THREE.Color(0x665500);
    quad.add(mesh);
    meshes.push(mesh);
  }
  // Forward arrow so front is obvious.
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, m.spanMm / 2 + 10), 40, 0x3b8eea, 14, 10);
  quad.add(arrow);
  scene.add(quad);
  if (!v3.dist) v3.dist = m.spanMm * 2.1;
  const place = () => {
    const yaw = (v3.yaw * Math.PI) / 180;
    const pitch = (Math.max(2, Math.min(89, v3.pitch)) * Math.PI) / 180;
    const d = v3.dist!;
    cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d + 20, Math.cos(yaw) * Math.cos(pitch) * d);
    cam.lookAt(0, 25, 0);
  };
  const el = renderer.domElement as HTMLCanvasElement;
  let drag: { x: number; y: number; moved: boolean } | undefined;
  el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    v3.yaw -= dx * 0.4;
    v3.pitch = Math.max(2, Math.min(89, v3.pitch + dy * 0.3));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  el.addEventListener('pointerup', (e) => {
    const wasClick = drag && !drag.moved;
    drag = undefined;
    if (!wasClick) return;
    const r = el.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
    const hit = ray.intersectObjects(meshes, false).find((x: any) => (x.object.material.opacity ?? 1) > 0.5) ?? ray.intersectObjects(meshes, false)[0];
    v3.picked = hit?.object.userData.partId;
    v3.pickedLabel = hit?.object.userData.label;
    render();
  });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    v3.dist = Math.max(m.spanMm * 0.8, Math.min(m.spanMm * 5, v3.dist! * (e.deltaY > 0 ? 1.1 : 0.9)));
  }, { passive: false });
  const ro = new ResizeObserver(() => {
    const W = host.clientWidth, H = host.clientHeight;
    if (W && H) { renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); }
  });
  ro.observe(host);
  const loop = () => {
    place();
    renderer.render(scene, cam);
    if (v3live) v3live.raf = requestAnimationFrame(loop);
  };
  v3live = { renderer, raf: 0, ro };
  loop();
}

interface SeriesR { t: number[]; ideal: number[]; recorded: number[] }
interface AxisR { axis: string; trackingErrRms: number; setpointRms: number; step?: { t: number[]; y: number[]; windows: number; overshootPct: number; delayMs: number; riseMs: number }; noise?: { unfiltered: number; filtered: number }; full: SeriesR; snap?: SeriesR & { at: number } }
interface LogReport { name: string; firmware: string; durationS: number; sampleHz: number; flyingS: number; frames: number; corrupt: number; vbat?: { start: number; min: number; end: number; low: number }; throttle?: { median: number; p90: number; max: number }; motors?: { avgPct: number[]; saturatedPct: number; jitterPct: number[] }; axes: AxisR[]; spectrum?: SpectrumR; checks: Array<{ level: 'good' | 'ok' | 'look'; title: string; text: string }> }
interface SpectrumR { freqs: number[]; axes: Array<{ axis: string; filtered: number[]; unfiltered?: number[] }>; peaks: Array<{ hz: number; amp: number; source: string }>; heat?: { source: string; throttleStep: number; values: number[][]; max: number }; nyquist: number }
interface ViewerR { rateHz: number; t: number[]; setpoint: number[][]; gyro: number[][]; motors: number[][]; throttle: number[]; vbat: number[] }
let openLog: { name: string; reports?: LogReport[]; part: number; error?: string; loading?: boolean } | undefined;
const C_IDEAL = '#3b8eea';
const C_REC = '#f47230';

interface FlightSumR { name: string; flyingS: number; jitterPct?: number; spectrum?: { freqs: number[]; amp: number[] }; axes: Array<{ axis: string; overshootPct?: number; delayMs?: number; missDps: number; noiseFiltered?: number; noiseUnfiltered?: number; step?: { t: number[]; y: number[] } }> }
interface FlightCompareR { flights: FlightSumR[]; changed: Array<{ key: string; label: string; values: Array<string | undefined> }>; summary: string[]; skipped: string[] }
const cmpLogs: { picked: string[]; result?: FlightCompareR; loading?: boolean; error?: string } = { picked: [] };
const CMP_COLORS = ['#58a6ff', '#f0883e', '#3fb950', '#c084fc', '#e5484d', '#e3b341'];
const MAX_COMPARE = 6;

async function logsTab(): Promise<string> {
  const logs = await window.omni.logs();
  cmpLogs.picked = cmpLogs.picked.filter((n) => logs.some((l) => l.name === n));
  const rows = logs.length
    ? logs.map((l) => `<tr${openLog?.name === l.name ? ' class="changed"' : ''}><td><label class="chk" title="Pick 2 to ${MAX_COMPARE} logs to compare"><input type="checkbox" data-cmplog="${esc(l.name)}" ${cmpLogs.picked.includes(l.name) ? 'checked' : ''} ${!cmpLogs.picked.includes(l.name) && cmpLogs.picked.length >= MAX_COMPARE ? 'disabled' : ''}></label></td><td>${esc(l.name)}</td><td class="muted">${kb(l.size)}</td><td class="muted">${when(l.at)}</td><td><button class="small" data-analyze="${esc(l.name)}">${openLog?.name === l.name ? 'Showing' : 'Analyze'}</button></td></tr>`).join('')
    : '<tr><td class="muted">No logs yet. Import your .BFL / .BBL files from the SD card.</td></tr>';
  const n = cmpLogs.picked.length;
  return `<h2>Logs</h2>
    <p class="muted">Like Blackbox Explorer, plus a plain-words check. Blue is <b>Ideal</b> (what your sticks asked for), orange is <b>Recorded</b> (what the quad did).</p>
    ${importReport()}
    ${compareHtml()}
    ${logReportHtml()}
    <div class="card"><h3>Your logs</h3><p class="muted small-text">Tick 2 to ${MAX_COMPARE} logs to <b>compare flights</b> (before and after a tune change, for example).</p><table class="list"><tr class="muted"><td>Compare</td><td>Log</td><td></td><td></td><td></td></tr>${rows}</table>
    <p><button id="import-btn">Import logs or backups…</button> <button id="cmp-logs" class="primary" ${n >= 2 && !cmpLogs.loading ? '' : 'disabled'}>${cmpLogs.loading ? 'Comparing…' : `Compare ${n >= 2 ? n + ' ' : ''}flights`}</button>
    ${n ? '<button id="cmp-clear" class="small">Clear ticks</button>' : ''}</p></div>`;
}

/** Compare flights card (like PIDtoolbox): step response, tracking and noise side by side, plus what changed in the tune. */
function compareHtml(): string {
  if (cmpLogs.error) return `<div class="problem stop">${esc(cmpLogs.error)}</div>`;
  const r = cmpLogs.result;
  if (!r) return '';
  if (r.flights.length < 2) return `<div class="card"><h3>Compare flights</h3><p class="muted">Need at least 2 logs that could be read.</p>${r.skipped.map((x) => `<div class="msg err">${esc(x)}</div>`).join('')}</div>`;
  const dot = (i: number) => `<span class="cmp-dot" style="background:${CMP_COLORS[i % CMP_COLORS.length]}"></span>`;
  const head = `<tr class="muted"><td></td>${r.flights.map((f, i) => `<td>${dot(i)}${esc(f.name)}</td>`).join('')}</tr>`;
  const metric = (label: string, fn: (f: FlightSumR) => string) => `<tr><td>${label}</td>${r.flights.map((f) => `<td>${fn(f)}</td>`).join('')}</tr>`;
  const ax = (f: FlightSumR, a: string) => f.axes.find((x) => x.axis === a);
  const rowsM = ['Roll', 'Pitch', 'Yaw'].flatMap((a) => [
    metric(`${a} overshoot`, (f) => (ax(f, a)?.overshootPct !== undefined ? `${ax(f, a)!.overshootPct}%` : '-')),
    metric(`${a} delay`, (f) => (ax(f, a)?.delayMs !== undefined ? `${ax(f, a)!.delayMs} ms` : '-')),
    metric(`${a} avg miss`, (f) => `${ax(f, a)?.missDps ?? '-'} deg/s`),
    metric(`${a} vibration (after filters)`, (f) => `${ax(f, a)?.noiseFiltered ?? '-'}`),
  ]).join('') + metric('Motor jitter', (f) => (f.jitterPct !== undefined ? `${f.jitterPct}%` : '-')) + metric('Flying time', (f) => `${f.flyingS} s`);
  const changed = r.changed.length
    ? `<table class="list small-text">${head}${r.changed.map((c) => `<tr><td>${esc(c.label)} <span class="muted">${esc(c.key)}</span></td>${c.values.map((v, i) => `<td${i && v !== c.values[i - 1] ? ' class="changed"' : ''}>${esc(v ?? '-')}</td>`).join('')}</tr>`).join('')}</table>`
    : '<p class="muted small-text">The tune settings saved in the logs are the same in every flight.</p>';
  return `<div class="card"><h3>Compare flights</h3>
    <p class="muted small-text">Oldest first. Each log uses its longest flight. ${r.flights.map((f, i) => `${dot(i)}${esc(f.name)}`).join(' &nbsp; ')}</p>
    <ul class="checks">${r.summary.map((x) => `<li class="small-text">${esc(x)}</li>`).join('')}</ul>
    ${r.skipped.map((x) => `<div class="msg err">${esc(x)}</div>`).join('')}
    <h4>What changed in the tune</h4>${changed}
    <h4>Step response</h4><p class="muted small-text">The dashed line is Ideal (a clean step to 1.0). A peak above 1.0 is overshoot (bounce-back); a curve further right is more delay.</p>
    <canvas class="chart" id="ch-cmp-step" height="300"></canvas>
    <h4>Noise (roll and pitch, after filters)</h4><canvas class="chart" id="ch-cmp-spec" height="260"></canvas>
    <h4>Numbers</h4><table class="list small-text">${head}${rowsM}</table>
    <p><button id="cmp-close" class="small">Close comparison</button></p></div>`;
}

function drawCompareCharts() {
  const r = cmpLogs.result;
  if (!r || r.flights.length < 2) return;
  const legend = r.flights.map((f, i) => [f.name.replace(/\.(bfl|bbl|txt)$/i, ''), CMP_COLORS[i % CMP_COLORS.length]] as [string, string]);
  const st = setupCanvas('ch-cmp-step');
  if (st) {
    const w = st.w / 3;
    ['Roll', 'Pitch', 'Yaw'].forEach((a, k) => {
      const lines: Line[] = [];
      let tmax = 500;
      r.flights.forEach((f, i) => {
        const s = f.axes.find((x) => x.axis === a)?.step;
        if (!s) return;
        tmax = s.t[s.t.length - 1] ?? tmax;
        lines.push({ x: s.t, y: s.y, color: CMP_COLORS[i % CMP_COLORS.length], width: 2 });
      });
      lines.unshift({ x: [0, 0.001, tmax], y: [0, 1, 1], color: '#8b949e', width: 1.5, dash: [6, 4] });
      plot(st.ctx, { x: k * w, y: 0, w, h: st.h }, lines, { title: a, xLabel: 'ms', yMin: 0, yMax: 1.6, });
    });
  }
  const sp = setupCanvas('ch-cmp-spec');
  if (sp) {
    const lines: Line[] = [];
    r.flights.forEach((f, i) => { if (f.spectrum) lines.push({ x: f.spectrum.freqs, y: f.spectrum.amp, color: CMP_COLORS[i % CMP_COLORS.length], width: 1.6 }); });
    if (lines.length) plot(sp.ctx, { x: 0, y: 0, w: sp.w, h: sp.h }, lines, { title: 'Gyro noise', xLabel: 'Hz', yLabel: 'deg/s', legend });
  }
}

function logReportHtml(): string {
  if (!openLog) return '';
  if (openLog.loading) return `<div class="card"><h3>${esc(openLog.name)}</h3><p class="muted">Reading and checking the log… big logs take a few seconds.</p></div>`;
  if (openLog.error) return `<div class="problem stop">${esc(openLog.error)}</div>`;
  const reps = openLog.reports ?? [];
  const r = reps[openLog.part];
  if (!r) return '';
  const parts = reps.length > 1 ? `<div class="row">${reps.map((x, i) => `<button class="small${i === openLog!.part ? ' primary' : ''}" data-logpart="${i}">Flight ${i + 1} (${x.flyingS}s)</button>`).join('')}</div>` : '';
  const icon = { good: '✅', ok: '🟡', look: '🔶' };
  const checks = r.checks.map((c) => `<li class="chk ${c.level}">${icon[c.level]} <b>${esc(c.title)}.</b> ${esc(c.text)}</li>`).join('');
  const tbl = `<table class="list small-text"><tr class="muted"><td></td>${r.axes.map((a) => `<td>${a.axis}</td>`).join('')}</tr>
    <tr><td>Overshoot</td>${r.axes.map((a) => `<td>${a.step ? a.step.overshootPct + '%' : '-'}</td>`).join('')}</tr>
    <tr><td>Delay (to 50%)</td>${r.axes.map((a) => `<td>${a.step && Number.isFinite(a.step.delayMs) ? a.step.delayMs + ' ms' : '-'}</td>`).join('')}</tr>
    <tr><td>Avg miss (tracking error)</td>${r.axes.map((a) => `<td>${a.trackingErrRms} deg/s</td>`).join('')}</tr>
    <tr><td>Vibration before / after filters</td>${r.axes.map((a) => `<td>${a.noise ? `${a.noise.unfiltered} / ${a.noise.filtered}` : '-'}</td>`).join('')}</tr></table>`;
  const facts = [
    `${r.durationS}s log, ${r.flyingS}s flying`,
    `${r.sampleHz} Hz`,
    r.vbat ? `battery ${r.vbat.start} V → ${r.vbat.end} V` : '',
    r.throttle ? `throttle median ${r.throttle.median}%, max ${r.throttle.max}%` : '',
    r.motors ? `motor jitter ${Math.max(...r.motors.jitterPct)}%` : '',
    r.corrupt ? `${r.corrupt} damaged spots skipped` : '',
  ].filter(Boolean).join(' · ');
  return `<div class="card logreport"><h3>${esc(r.name)}</h3>${parts}<p class="muted small-text">${esc(facts)} · ${esc(r.firmware)}</p>
    <ul class="checks">${checks}</ul>${tbl}</div>
    <div class="card"><h3>1. Whole flight: Ideal vs Recorded</h3><canvas class="chart" id="ch-full" height="560"></canvas></div>
    <div class="card"><h3>2. Biggest stick snap (zoomed in)</h3><p class="muted small-text">1.2 seconds around the fastest stick move on each axis. <span style="color:#3b8eea">Blue = Ideal</span>, <span style="color:#f47230">orange = Recorded</span>.</p><canvas class="chart" id="ch-snap" height="300"></canvas></div>
    <div class="card"><h3>3. Step response vs Ideal</h3><p class="muted small-text">How the quad answers a sudden stick move, averaged over the whole flight. Ideal is a clean step to 1.0: a peak above it is overshoot, a slow rise is delay.</p><canvas class="chart" id="ch-step" height="320"></canvas></div>
    ${spectrumHtml(r)}${viewerHtml()}`;
}

interface Line { x: number[]; y: number[]; color: string; width?: number; dash?: number[] }
// ---- 4/5. Noise spectrum (Blackbox Explorer's analyser) ----
let specLog = false;
function spectrumHtml(r: LogReport): string {
  const s = r.spectrum;
  if (!s) return '<div class="card"><h3>4. Noise spectrum</h3><p class="muted">This log has no gyro data to analyse.</p></div>';
  const hasUnf = s.axes.some((a) => a.unfiltered);
  const peaks = s.peaks.length ? `Biggest noise: ${s.peaks.map((p) => `${p.hz} Hz`).join(', ')} (${s.peaks[0].source === 'unfiltered' ? 'before filtering' : 'after filtering'}).` : 'No strong noise peaks above 80 Hz.';
  return `<div class="card"><h3>4. Noise spectrum</h3>
    <p class="muted small-text">Like Blackbox Explorer's analyser: how much vibration the gyro sees at each frequency while flying. ${hasUnf ? 'Dashed = before the filters (what the frame really shakes), solid = after (what the PID loop sees).' : 'Only the filtered gyro was logged (turn off "Leave out gyrounfilt" on the Blackbox tab to see both).'} Up to ${Math.round(s.nyquist)} Hz (half the log rate).</p>
    <div class="row"><label class="chk"><input type="checkbox" id="spec-log" ${specLog ? 'checked' : ''}> Log scale</label><span class="small-text">${esc(peaks)}</span></div>
    <canvas class="chart" id="ch-spec" height="300"></canvas></div>
    ${s.heat ? `<div class="card"><h3>5. Noise vs throttle</h3><p class="muted small-text">Each row is a throttle level, each column a frequency; brighter = more vibration (${s.heat.source === 'unfiltered' ? 'before filtering' : 'after filtering'}). A bright line that slants right as throttle goes up is motor/prop noise (the RPM filter follows it). A straight vertical line is frame resonance or something loose.</p>
    <canvas class="chart" id="ch-heat" height="320"></canvas></div>` : ''}`;
}

function drawSpectrum(r: LogReport) {
  const s = r.spectrum;
  if (!s) return;
  const axisColors = ['#e5484d', '#30a46c', '#8e4ec6'];
  const c = setupCanvas('ch-spec');
  if (c) {
    const tf = (v: number) => (specLog ? Math.log10(Math.max(v, 0.001)) : v);
    const lines: Line[] = [];
    s.axes.forEach((a, i) => {
      if (a.unfiltered) lines.push({ x: s.freqs, y: a.unfiltered.map(tf), color: axisColors[i], width: 1, dash: [4, 3] });
      lines.push({ x: s.freqs, y: a.filtered.map(tf), color: axisColors[i], width: 1.8 });
    });
    plot(c.ctx, { x: 0, y: 0, w: c.w, h: c.h }, lines, { title: 'Gyro noise', xLabel: 'Hz', yLabel: specLog ? 'log10 deg/s' : 'deg/s', legend: s.axes.map((a, i) => [a.axis, axisColors[i]] as [string, string]) });
  }
  const h = s.heat;
  const hc = setupCanvas('ch-heat');
  if (h && hc) {
    const { ctx, w, h: H } = hc;
    const L = 52, B = 26, T = 10, R = 10;
    const pw = w - L - R, ph = H - T - B;
    const rows = h.values.length, cols = h.values[0].length;
    for (let r0 = 0; r0 < rows; r0++) for (let k = 0; k < cols; k++) {
      const v = Math.sqrt(h.values[r0][k] / h.max);
      ctx.fillStyle = `hsl(${40 - v * 40}, 100%, ${Math.round(v * 60)}%)`;
      ctx.fillRect(L + (k / cols) * pw, T + ph - ((r0 + 1) / rows) * ph, pw / cols + 1, ph / rows + 1);
    }
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text').trim() || '#ddd';
    ctx.font = '11px system-ui, sans-serif';
    for (let p = 0; p <= 100; p += 25) ctx.fillText(`${p}%`, 6, T + ph - (p / 100) * ph + (p === 100 ? 10 : 4));
    for (let f = 0; f < s.nyquist - 30; f += s.nyquist > 400 ? 100 : 50) ctx.fillText(String(f), L + (f / s.nyquist) * pw - 8, T + ph + 16);
    ctx.fillText('Hz', L + pw - 14, T + ph + 16);
    ctx.fillText('thr', 6, T + ph + 20);
  }
}

// ---- 6. Log viewer (scrub through the flight, with DVR video) ----
const viewer: { key?: string; data?: ViewerR; loading?: boolean; error?: string; pos: number; windowS: number; playing: boolean; speed: number; videoUrl?: string; videoName?: string; offset: number; raf?: number; lastTick?: number } = { pos: 0, windowS: 2, playing: false, speed: 1, offset: 0 };

function viewerHtml(): string {
  const key = openLog ? `${openLog.name}#${openLog.part}` : '';
  if (viewer.key !== key) {
    stopViewer();
    Object.assign(viewer, { key, data: undefined, loading: false, error: undefined, pos: 0 });
  }
  const d = viewer.data;
  const dur = d ? d.t[d.t.length - 1] ?? 0 : 0;
  return `<div class="card"><h3>6. Log viewer</h3>
    <p class="muted small-text">Scrub through the flight like Blackbox Explorer. Load your goggle DVR to watch it in sync: line them up with "Log starts at" (how many seconds into the video the log begins), e.g. find the arming beep or first punch in both.</p>
    ${!d ? `<div class="row"><button id="lv-load" ${viewer.loading ? 'disabled' : ''}>${viewer.loading ? 'Loading…' : 'Open the log viewer'}</button></div>${viewer.error ? `<div class="problem stop">${esc(viewer.error)}</div>` : ''}` : `
    <div class="lv-wrap"><div class="lv-video">${viewer.videoUrl ? `<video id="lv-video" src="${viewer.videoUrl}" muted></video><div class="small-text muted">${esc(viewer.videoName ?? '')}</div>` : '<div class="lv-novideo muted small-text">No video loaded</div>'}
      <label class="small-text">DVR video <input type="file" id="lv-file" accept="video/*"></label>
      <label class="small-text">Log starts at <input type="number" class="num" id="lv-offset" step="0.1" value="${viewer.offset}"> s in the video</label></div>
    <div class="lv-readout small-text" id="lv-readout"></div></div>
    <div class="row"><button id="lv-play">${viewer.playing ? '⏸ Pause' : '▶ Play'}</button>
      <select id="lv-speed">${[0.25, 0.5, 1].map((x) => `<option value="${x}" ${x === viewer.speed ? 'selected' : ''}>${x}x</option>`).join('')}</select>
      <select id="lv-window">${[0.5, 1, 2, 5, 10].map((x) => `<option value="${x}" ${x === viewer.windowS ? 'selected' : ''}>${x} s window</option>`).join('')}</select>
      <span class="small-text" id="lv-time">${viewer.pos.toFixed(2)} / ${dur.toFixed(1)} s</span></div>
    <input type="range" id="lv-pos" class="grow lv-pos" min="0" max="${dur}" step="0.01" value="${viewer.pos}">
    <canvas class="chart" id="ch-view" height="520"></canvas>`}</div>`;
}

function lowerBound(a: number[], v: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

function drawViewer() {
  const d = viewer.data;
  const c = setupCanvas('ch-view');
  if (!d || !c) return;
  const half = viewer.windowS / 2;
  const i0 = lowerBound(d.t, viewer.pos - half);
  const i1 = Math.min(d.t.length, lowerBound(d.t, viewer.pos + half) + 1);
  const t = d.t.slice(i0, i1);
  const panels = 4;
  const ph = c.h / panels;
  const names = ['Roll', 'Pitch', 'Yaw'];
  for (let a = 0; a < 3; a++) {
    const sp = d.setpoint[a].slice(i0, i1);
    const gy = d.gyro[a].slice(i0, i1);
    const lim = Math.max(100, ...sp.map(Math.abs), ...gy.map(Math.abs)) * 1.1;
    plot(c.ctx, { x: 0, y: a * ph, w: c.w, h: ph }, [
      { x: t, y: sp, color: C_IDEAL, width: 1.6 },
      { x: t, y: gy, color: C_REC, width: 1 },
      { x: [viewer.pos, viewer.pos], y: [-lim, lim], color: '#ffbb00', width: 1 },
    ], { title: names[a], yLabel: 'deg/s', yMin: -lim, yMax: lim, legend: a === 0 ? [['Ideal', C_IDEAL], ['Recorded', C_REC]] : undefined });
  }
  const mc = ['#e5484d', '#30a46c', '#3b8eea', '#c69026'];
  const lines: Line[] = d.motors.map((m, k) => ({ x: t, y: m.slice(i0, i1), color: mc[k], width: 1.2 }));
  if (d.throttle.length) lines.push({ x: t, y: d.throttle.slice(i0, i1), color: '#999', width: 1, dash: [4, 3] });
  lines.push({ x: [viewer.pos, viewer.pos], y: [0, 100], color: '#ffbb00', width: 1 });
  plot(c.ctx, { x: 0, y: 3 * ph, w: c.w, h: ph }, lines, { title: 'Motors and throttle', yLabel: '%', xLabel: 'seconds', yMin: 0, yMax: 100, legend: [...d.motors.map((_, k) => [`M${k + 1}`, mc[k]] as [string, string]), ['Throttle', '#999']] });
  const i = Math.min(d.t.length - 1, lowerBound(d.t, viewer.pos));
  const ro = document.getElementById('lv-readout');
  if (ro) ro.innerHTML = `<table class="kv"><tr><td>Time</td><td>${viewer.pos.toFixed(2)} s</td></tr>
    <tr><td>Throttle</td><td>${d.throttle[i] ?? '-'}%</td></tr>
    <tr><td>Motors</td><td>${d.motors.map((m) => `${Math.round(m[i])}%`).join(' · ')}</td></tr>
    ${d.vbat.length ? `<tr><td>Battery</td><td>${d.vbat[i]?.toFixed(2)} V</td></tr>` : ''}
    <tr><td>Roll / Pitch / Yaw</td><td>${[0, 1, 2].map((a) => Math.round(d.gyro[a][i])).join(' / ')} deg/s</td></tr></table>`;
  const tt = document.getElementById('lv-time');
  if (tt) tt.textContent = `${viewer.pos.toFixed(2)} / ${(d.t[d.t.length - 1] ?? 0).toFixed(1)} s`;
  const slider = document.getElementById('lv-pos') as HTMLInputElement | null;
  if (slider && document.activeElement !== slider) slider.value = String(viewer.pos);
}

function stopViewer() {
  viewer.playing = false;
  if (viewer.raf) cancelAnimationFrame(viewer.raf);
  viewer.raf = undefined;
  (document.getElementById('lv-video') as HTMLVideoElement | null)?.pause();
}

function viewerTick(now: number) {
  const d = viewer.data;
  if (!viewer.playing || !d || activeTab !== 'logs') return stopViewer();
  const v = document.getElementById('lv-video') as HTMLVideoElement | null;
  if (v && !v.paused && v.readyState >= 2) viewer.pos = v.currentTime - viewer.offset;
  else viewer.pos += ((now - (viewer.lastTick ?? now)) / 1000) * viewer.speed;
  viewer.lastTick = now;
  const end = d.t[d.t.length - 1] ?? 0;
  if (viewer.pos >= end) {
    viewer.pos = end;
    stopViewer();
    const b = document.getElementById('lv-play');
    if (b) b.textContent = '▶ Play';
  }
  drawViewer();
  if (viewer.playing) viewer.raf = requestAnimationFrame(viewerTick);
}

function syncVideo() {
  const v = document.getElementById('lv-video') as HTMLVideoElement | null;
  if (!v) return;
  const want = viewer.pos + viewer.offset;
  if (want >= 0 && Number.isFinite(v.duration) && want <= v.duration) v.currentTime = want;
}

function wireViewer() {
  document.getElementById('spec-log')?.addEventListener('change', (e) => {
    specLog = (e.target as HTMLInputElement).checked;
    const r = openLog?.reports?.[openLog.part];
    if (r) drawSpectrum(r);
  });
  document.getElementById('lv-load')?.addEventListener('click', async () => {
    if (!openLog) return;
    viewer.loading = true;
    render();
    try {
      viewer.data = await window.omni.logViewer(openLog.name, openLog.part);
    } catch (e) {
      viewer.error = String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
    viewer.loading = false;
    render();
  });
  if (!viewer.data || !document.getElementById('ch-view')) return;
  drawViewer();
  const pos = document.getElementById('lv-pos') as HTMLInputElement | null;
  pos?.addEventListener('input', () => {
    viewer.pos = Number(pos.value);
    syncVideo();
    drawViewer();
  });
  document.getElementById('lv-play')?.addEventListener('click', (e) => {
    const b = e.target as HTMLButtonElement;
    if (viewer.playing) {
      stopViewer();
      b.textContent = '▶ Play';
      return;
    }
    const d = viewer.data!;
    if (viewer.pos >= (d.t[d.t.length - 1] ?? 0)) viewer.pos = 0;
    viewer.playing = true;
    viewer.lastTick = performance.now();
    const v = document.getElementById('lv-video') as HTMLVideoElement | null;
    if (v) {
      syncVideo();
      v.playbackRate = viewer.speed;
      if (viewer.pos + viewer.offset >= 0) void v.play().catch(() => undefined);
    }
    b.textContent = '⏸ Pause';
    viewer.raf = requestAnimationFrame(viewerTick);
  });
  document.getElementById('lv-speed')?.addEventListener('change', (e) => {
    viewer.speed = Number((e.target as HTMLSelectElement).value);
    const v = document.getElementById('lv-video') as HTMLVideoElement | null;
    if (v) v.playbackRate = viewer.speed;
  });
  document.getElementById('lv-window')?.addEventListener('change', (e) => {
    viewer.windowS = Number((e.target as HTMLSelectElement).value);
    drawViewer();
  });
  document.getElementById('lv-offset')?.addEventListener('change', (e) => {
    viewer.offset = Number((e.target as HTMLInputElement).value) || 0;
    syncVideo();
  });
  document.getElementById('lv-file')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (viewer.videoUrl) URL.revokeObjectURL(viewer.videoUrl);
    viewer.videoUrl = URL.createObjectURL(f);
    viewer.videoName = f.name;
    stopViewer();
    render();
  });
  document.getElementById('lv-video')?.addEventListener('loadedmetadata', syncVideo);
}


/** Draws one chart panel inside a canvas rectangle. */
function plot(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, lines: Line[], o: { title: string; xLabel?: string; yLabel?: string; yMin?: number; yMax?: number; legend?: Array<[string, string]> }) {
  const css = getComputedStyle(document.body);
  const ink = css.getPropertyValue('--text').trim() || '#ddd';
  const grid = 'rgba(128,128,128,0.25)';
  const L = 52, R = 10, T = 22, B = 26;
  const px = box.x + L, py = box.y + T, pw = box.w - L - R, ph = box.h - T - B;
  let xmin = Infinity, xmax = -Infinity, ymin = o.yMin ?? Infinity, ymax = o.yMax ?? -Infinity;
  for (const l of lines) {
    for (const v of l.x) { if (v < xmin) xmin = v; if (v > xmax) xmax = v; }
    if (o.yMin === undefined || o.yMax === undefined) for (const v of l.y) { if (v < ymin) ymin = v; if (v > ymax) ymax = v; }
  }
  if (!(xmax > xmin)) xmax = xmin + 1;
  if (!(ymax > ymin)) { ymax = ymin + 1; }
  const pad = (ymax - ymin) * 0.06;
  if (o.yMin === undefined) ymin -= pad;
  if (o.yMax === undefined) ymax += pad;
  const X = (v: number) => px + ((v - xmin) / (xmax - xmin)) * pw;
  const Y = (v: number) => py + ph - ((v - ymin) / (ymax - ymin)) * ph;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = ink;
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  const nice = (span: number) => { const p = Math.pow(10, Math.floor(Math.log10(span / 5))); return [1, 2, 5, 10].map((m) => m * p).find((s) => span / s <= 6) ?? p * 10; };
  const ys = nice(ymax - ymin);
  for (let v = Math.ceil(ymin / ys) * ys; v <= ymax; v += ys) {
    ctx.beginPath(); ctx.moveTo(px, Y(v)); ctx.lineTo(px + pw, Y(v)); ctx.stroke();
    ctx.fillText(String(Math.round(v * 100) / 100), box.x + 4, Y(v) + 4);
  }
  const xs = nice(xmax - xmin);
  for (let v = Math.ceil(xmin / xs) * xs; v <= xmax; v += xs) {
    ctx.beginPath(); ctx.moveTo(X(v), py); ctx.lineTo(X(v), py + ph); ctx.stroke();
    ctx.fillText(String(Math.round(v * 100) / 100), X(v) - 8, py + ph + 14);
  }
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(o.title, px, box.y + 14);
  ctx.font = '11px system-ui, sans-serif';
  if (o.xLabel) ctx.fillText(o.xLabel, px + pw - ctx.measureText(o.xLabel).width, py + ph + 24);
  if (o.yLabel) ctx.fillText(o.yLabel, box.x + 4, py - 6);
  ctx.save();
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
  for (const l of lines) {
    ctx.strokeStyle = l.color; ctx.lineWidth = l.width ?? 1.2; ctx.setLineDash(l.dash ?? []);
    ctx.beginPath();
    l.x.forEach((v, i) => (i ? ctx.lineTo(X(v), Y(l.y[i])) : ctx.moveTo(X(v), Y(l.y[i]))));
    ctx.stroke();
  }
  ctx.restore();
  ctx.setLineDash([]);
  if (o.legend) {
    let lx = px + pw - 10;
    for (const [label, color] of [...o.legend].reverse()) {
      const w = ctx.measureText(label).width;
      lx -= w + 26;
      ctx.fillStyle = color; ctx.fillRect(lx, box.y + 6, 14, 4);
      ctx.fillStyle = ink; ctx.fillText(label, lx + 18, box.y + 12);
    }
  }
}

function setupCanvas(id: string): { ctx: CanvasRenderingContext2D; w: number; h: number } | undefined {
  const c = document.getElementById(id) as HTMLCanvasElement | null;
  if (!c) return undefined;
  const w = c.clientWidth || 900;
  const h = Number(c.getAttribute('height'));
  const dpr = window.devicePixelRatio || 1;
  c.width = w * dpr;
  c.height = h * dpr;
  c.style.height = `${h}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return { ctx, w, h };
}

function drawLogCharts() {
  const r = openLog?.reports?.[openLog.part];
  if (!r) return;
  const legend: Array<[string, string]> = [['Ideal (setpoint)', C_IDEAL], ['Recorded (gyro)', C_REC]];
  const full = setupCanvas('ch-full');
  if (full) {
    const h = full.h / r.axes.length;
    r.axes.forEach((a, i) => {
      const lim = Math.max(150, ...a.full.ideal.map(Math.abs)) * 1.4;
      plot(full.ctx, { x: 0, y: i * h, w: full.w, h }, [
        { x: a.full.t, y: a.full.ideal, color: C_IDEAL, width: 1.6 },
        { x: a.full.t, y: a.full.recorded, color: C_REC, width: 0.9 },
      ], { title: `${a.axis} (avg miss ${a.trackingErrRms} deg/s)`, yLabel: 'deg/s', xLabel: i === r.axes.length - 1 ? 'seconds' : undefined, yMin: -lim, yMax: lim, legend: i === 0 ? legend : undefined });
    });
  }
  const snap = setupCanvas('ch-snap');
  if (snap) {
    const w = snap.w / r.axes.length;
    r.axes.forEach((a, i) => {
      if (!a.snap) return;
      plot(snap.ctx, { x: i * w, y: 0, w, h: snap.h }, [
        { x: a.snap.t, y: a.snap.ideal, color: C_IDEAL, width: 2 },
        { x: a.snap.t, y: a.snap.recorded, color: C_REC, width: 1.6 },
      ], { title: `${a.axis} at ${a.snap.at}s${a.step && Number.isFinite(a.step.delayMs) ? ` (delay ~${a.step.delayMs} ms)` : ''}`, yLabel: 'deg/s', xLabel: 'seconds' });
    });
  }
  const step = setupCanvas('ch-step');
  if (step) {
    const axisColors = ['#e5484d', '#30a46c', '#8e4ec6'];
    const withStep = r.axes.filter((a) => a.step);
    const t = withStep[0]?.step?.t ?? [0, 500];
    const lines: Line[] = [{ x: [0, 0.001, t[t.length - 1]], y: [0, 1, 1], color: C_IDEAL, width: 2, dash: [6, 4] }];
    withStep.forEach((a) => lines.push({ x: a.step!.t, y: a.step!.y, color: axisColors[r.axes.indexOf(a)], width: 2 }));
    plot(step.ctx, { x: 0, y: 0, w: step.w, h: step.h }, lines, {
      title: 'Step response', xLabel: 'milliseconds', yMin: 0, yMax: 1.6,
      legend: [['Ideal', C_IDEAL], ...withStep.map((a) => [`${a.axis} ${a.step!.overshootPct}% / ${a.step!.delayMs} ms`, axisColors[r.axes.indexOf(a)]] as [string, string])],
    });
  }
}

function wireLibrary() {
  document.getElementById('bug-make')?.addEventListener('click', async () => {
    const t = (document.getElementById('bug-text') as HTMLInputElement).value;
    try {
      const r = await window.omni.bugReport(t);
      bugMsg = `Saved ${r.file}. The folder is open so you can attach it.`;
    } catch (e) {
      bugMsg = `Couldn't make the report: ${String((e as Error)?.message ?? e)}`;
    }
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) =>
    b.addEventListener('click', () => {
      activeTab = b.dataset.go!;
      render();
    }),
  );
  document.getElementById('open-backups')?.addEventListener('click', () => window.omni.openBackups());
  document.querySelectorAll<HTMLButtonElement>('[data-analyze]').forEach((b) =>
    b.addEventListener('click', async () => {
      const name = b.dataset.analyze!;
      if (openLog?.name === name && openLog.reports) return;
      openLog = { name, part: 0, loading: true };
      render();
      try {
        const reports = await window.omni.analyzeLog(name);
        // longest flight first
        const best = reports.reduce((bi, x, i) => (x.flyingS > reports[bi].flyingS ? i : bi), 0);
        openLog = { name, reports, part: best };
      } catch (err) {
        openLog = { name, part: 0, error: String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') };
      }
      if (activeTab === 'logs') render();
    }),
  );
  document.querySelectorAll<HTMLButtonElement>('[data-logpart]').forEach((b) =>
    b.addEventListener('click', () => {
      if (openLog) openLog.part = Number(b.dataset.logpart);
      render();
    }),
  );
  document.querySelectorAll<HTMLInputElement>('[data-cmplog]').forEach((b) =>
    b.addEventListener('change', () => {
      const n = b.dataset.cmplog!;
      cmpLogs.picked = b.checked ? [...new Set([...cmpLogs.picked, n])].slice(0, MAX_COMPARE) : cmpLogs.picked.filter((x) => x !== n);
      render();
    }),
  );
  document.getElementById('cmp-clear')?.addEventListener('click', () => { cmpLogs.picked = []; render(); });
  document.getElementById('cmp-close')?.addEventListener('click', () => { cmpLogs.result = undefined; cmpLogs.error = undefined; render(); });
  document.getElementById('cmp-logs')?.addEventListener('click', async () => {
    cmpLogs.loading = true;
    cmpLogs.error = undefined;
    render();
    try {
      const all = await window.omni.logs();
      const at = (n: string) => all.find((l) => l.name === n)?.at ?? '';
      const names = [...cmpLogs.picked].sort((a, b) => at(a).localeCompare(at(b)) || a.localeCompare(b));
      cmpLogs.result = await window.omni.compareLogs(names);
    } catch (err) {
      cmpLogs.error = String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
    cmpLogs.loading = false;
    if (activeTab === 'logs') render();
  });
  if (activeTab === 'logs') {
    drawCompareCharts();
    drawLogCharts();
    const rr = openLog?.reports?.[openLog.part];
    if (rr) drawSpectrum(rr);
    wireViewer();
  }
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
  document.querySelectorAll<HTMLButtonElement>('[data-restore]').forEach((b) =>
    b.addEventListener('click', async () => {
      const name = b.dataset.restore!;
      if (!confirm(`Restore this backup to the quad?\n\n${name}\n\nThe FC goes back to defaults and gets this backup's settings, NOT saved. A backup of the quad as it is now is saved first. Settings and switches locked in your My quad profile stay as they are now.\n\nAfterwards: check the tabs, then Save. Or disconnect to throw it away.`)) return;
      restoreBusy = true;
      restoreMsg = { kind: 'warn', html: 'Restoring… this takes about a minute. Don\'t unplug.' };
      render();
      const r = await window.omni.restoreBackup(name);
      state = r.state;
      restoreBusy = false;
      cfg.data = undefined;
      tune.values = undefined;
      if (r.message) restoreMsg = { kind: 'stop', html: esc(r.message) };
      else {
        const bits = [`Sent ${r.applied} lines from <b>${esc(name)}</b>. <b>Not saved yet</b>: check the tabs, then press Save (or disconnect to throw it away).`];
        if (r.kept.length) bits.push(...r.kept.map(esc));
        if (r.errors.length) bits.push(`The FC refused ${r.errors.length} line${r.errors.length === 1 ? '' : 's'}: ${esc(r.errors.slice(0, 5).join('; '))}${r.errors.length > 5 ? '…' : ''}`);
        restoreMsg = { kind: r.errors.length ? 'warn' : 'ok', html: bits.join('<br>') };
      }
      render();
    }),
  );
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

/** Text being typed in the CLI box, kept across screen refreshes so nothing typed is lost. */
let cliDraft = '';
/** Lines Claude suggested that the user moved to the CLI tab; each one is sent only on a button press. */
let cliPending: string[] = [];
/** Who suggested the pending lines (Claude, the Wiring tab...). */
let cliPendingFrom = 'Claude';
let cliQueue: Promise<void> = Promise.resolve();
/** Pasted text as separate commands: trimmed, blank lines and # comments left out. */
function cliLines(text: string): string[] {
  return text.split(/\r?\n|\r/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}
/** Commands run one at a time, in the order typed, even when typed quickly. */
function queueCli(line: string) {
  if (!line.trim()) return;
  cliQueue = cliQueue.then(() => runCli(line)).catch((e) => {
    cliLog.push(`<span class="deny">${esc(String((e as Error)?.message ?? e))}</span>`);
    render();
  });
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
  const pm = r.policy.verdict !== 'deny' ? (r.output ?? '').match(/^profile\s+(\d)\s*$/m) ?? line.trim().match(/^profile\s+(\d)$/) : null;
  if (pm) profileSeen = Number(pm[1]);
  if (r.state.mode === 'disconnected') profileSeen = undefined;
  state = r.state;
  render();
}

// ---- Bluetooth (BLE): the screen holds the GATT link and passes bytes to the main process ----
type BleChar = { writeValueWithoutResponse?(v: BufferSource): Promise<void>; writeValueWithResponse?(v: BufferSource): Promise<void>; writeValue(v: BufferSource): Promise<void>; startNotifications(): Promise<unknown>; addEventListener(t: string, cb: (e: Event) => void): void; value?: DataView; properties: { writeWithoutResponse: boolean } };
const bleLink: { device?: { name?: string; gatt?: { connected: boolean; connect(): Promise<unknown>; disconnect(): void }; addEventListener(t: string, cb: () => void): void }; write?: BleChar; wired?: boolean } = {};

async function bleOpen(): Promise<{ ok: boolean; message: string }> {
  const nav = navigator as unknown as { bluetooth?: { requestDevice(o: unknown): Promise<NonNullable<typeof bleLink.device>> } };
  if (!nav.bluetooth) return { ok: false, message: "This PC's Bluetooth isn't available to the app. Turn Bluetooth on in Windows settings and try again." };
  const known = await window.omni.bleDevices();
  if (!bleLink.wired) {
    bleLink.wired = true;
    window.omni.onBleWrite(async (id, bytes) => {
      try {
        const c = bleLink.write;
        if (!c) throw new Error('Bluetooth link is closed.');
        const v = Uint8Array.from(bytes);
        if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(v);
        else if (c.writeValueWithResponse) await c.writeValueWithResponse(v);
        else await c.writeValue(v);
        window.omni.bleAck(id);
      } catch (e) {
        window.omni.bleAck(id, String((e as Error)?.message ?? e));
      }
    });
    window.omni.onBleClose(() => bleClose());
  }
  try {
    const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: known.map((k) => k.service) });
    const r = await bleAttach(device, known);
    if (!r.ok) device.gatt?.disconnect();
    else {
      bleLink.device = device;
      // The FC reboots after Save: try to get the link back for the reconnect.
      device.addEventListener('gattserverdisconnected', () => {
        bleLink.write = undefined;
        window.omni.bleUp(false);
        if (bleLink.device !== device) return;
        void (async () => {
          for (let i = 0; i < 8 && bleLink.device === device; i++) {
            await new Promise((res) => setTimeout(res, 1000));
            if ((await bleAttach(device, known).catch(() => ({ ok: false }))).ok) return;
          }
          window.omni.bleDropped();
        })();
      });
    }
    return r;
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    return { ok: false, message: /cancel|not found|no device/i.test(m) ? 'No flight controller found over Bluetooth. Plug the battery in (the Bluetooth module needs power), close the SpeedyBee app on your phone, keep the PC within a few metres, and try again.' : `Bluetooth: ${m}` };
  }
}
async function bleAttach(device: NonNullable<typeof bleLink.device>, known: Array<{ name: string; service: string; write: string; notify: string }>): Promise<{ ok: boolean; message: string }> {
  const server = (await device.gatt!.connect()) as { getPrimaryService(u: string): Promise<{ getCharacteristic(u: string): Promise<BleChar> }> };
  let found: (typeof known)[number] | undefined;
  let svc: Awaited<ReturnType<typeof server.getPrimaryService>> | undefined;
  for (const k of known) {
    svc = await server.getPrimaryService(k.service).catch(() => undefined);
    if (svc) { found = k; break; }
  }
  if (!found || !svc) return { ok: false, message: `Found "${device.name ?? 'a device'}" but it doesn't offer a Bluetooth serial link the app knows.` };
  const write = await svc.getCharacteristic(found.write);
  const notify = found.notify === found.write ? write : await svc.getCharacteristic(found.notify);
  notify.addEventListener('characteristicvaluechanged', (e) => {
    const v = (e.target as unknown as BleChar).value;
    if (v) window.omni.bleData(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)));
  });
  await notify.startNotifications();
  bleLink.write = write;
  window.omni.bleUp(true);
  return { ok: true, message: `Bluetooth: ${device.name ?? found.name}` };
}
function bleClose() {
  window.omni.bleUp(false);
  const d = bleLink.device;
  bleLink.device = undefined;
  bleLink.write = undefined;
  try { d?.gatt?.disconnect(); } catch { /* already gone */ }
}

async function onConnectClick() {
  profileSeen = undefined;
  busy = true;
  render();
  try {
    if (state.practice) {
      state = await window.omni.practiceStop();
      lastResult = undefined;
      $<HTMLSelectElement>('mode').value = 'betaflight';
    } else if (state.mode !== 'disconnected') {
      if (state.unsaved && !confirm('You have unsaved changes. Disconnecting reboots the FC and throws them away. Continue?')) return;
      state = await window.omni.disconnect();
      lastResult = undefined;
      bleClose();
    } else if ($<HTMLSelectElement>('mode').value === 'radio') {
      activeTab = 'radio';
      if (radioUi.st.connected) {
        if (radioUi.edits.length && !confirm('Throw away the radio changes you have not written?')) return;
        await radioDisconnect();
      } else await radioConnect(false);
    } else if ($<HTMLSelectElement>('mode').value.startsWith('practice')) {
      const v = $<HTMLSelectElement>('mode').value;
      const r = await window.omni.practiceStart(v.startsWith('practice:') ? v.slice(9) : undefined);
      if (!r.ok) alert(r.message);
      else {
        lastResult = r.result;
        state = r.state!;
        activeTab = 'setup';
      }
    } else if ($<HTMLSelectElement>('mode').value === 'betaflight-ble') {
      const opened = await bleOpen();
      if (!opened.ok) {
        lastResult = { ok: false, reason: 'no-answer', message: opened.message } as ConnectResult;
      } else {
        const r = await window.omni.connect('betaflight', true);
        lastResult = r.result;
        state = r.state;
        if (state.mode === 'disconnected') bleClose();
        else activeTab = 'setup';
      }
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
  const viaBle = state.port === 'bluetooth';
  if (state.mode !== 'disconnected' && !state.practice && (sel.value === 'betaflight-ble') !== viaBle && (sel.value === 'betaflight' || sel.value === 'betaflight-ble' || viaBle)) {
    alert(viaBle ? 'Connected over Bluetooth. Disconnect first to use USB or ESC mode (ESC mode needs USB).' : 'Disconnect first, then pick Bluetooth and Connect.');
    sel.value = viaBle ? 'betaflight-ble' : state.mode;
    return;
  }
  if (sel.value.startsWith('practice') && state.mode !== 'disconnected') {
    if (!state.practice) alert('Disconnect your quad first, then pick Practice and click Connect.');
    else alert('Stop practice first, then pick the other quad.');
    sel.value = state.practice ? practiceValue() : state.mode;
    return;
  }
  if (sel.value === 'radio') {
    activeTab = 'radio';
    if (state.mode !== 'disconnected') {
      sel.value = state.practice ? practiceValue() : state.mode;
      if (!radioUi.st.connected) {
        render();
        await radioConnect(false);
      }
    }
    render();
    return;
  }
  if (state.mode === 'disconnected' || sel.value === state.mode) {
    renderTopbar();
    return;
  }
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

/** Personal locks (My quad) can be lifted where they show, after a warning. */
function unlockBtn(key: string): string {
  return myQuad ? ` <button class="small unlock" data-unlock="${esc(key)}" title="Remove this lock from your My quad profile">Unlock</button>` : '';
}
async function unlockFromProfile(key: string) {
  if (!myQuad) return;
  const [kind, what] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const p: QuadProfileR = JSON.parse(JSON.stringify(myQuad));
  let text = '';
  if (kind === 'set') {
    p.protectedSettings = p.protectedSettings.filter((n) => n !== what);
    text = `${what} was locked in your My quad profile so it wouldn't be changed by mistake.`;
  } else if (kind === 'aux') {
    const a = p.protectedAux.find((x) => x.channel === Number(what));
    p.protectedAux = p.protectedAux.filter((x) => x.channel !== Number(what));
    text = `AUX${Number(what) + 1}${a ? ` (${a.label})` : ''} was locked in your My quad profile so its modes wouldn't be changed by mistake.`;
  } else if (kind === 'escdir') {
    p.lockMotorDirection = false;
    text = 'Motor direction was locked in your My quad profile. A wrong direction makes the quad flip on takeoff.';
  } else return;
  if (!confirm(`Unlock it?\n\n${text}\n\nAfter unlocking you can edit it here. Changes still need Apply/Write and your confirm, and you can lock it again on Home > My quad.`)) return;
  myQuad = await window.omni.profileSave(p);
  mq.draft = undefined;
  if (kind === 'set') delete cfg.meta[what];
  tune.layout = undefined;
  if (kind === 'escdir') escMsg = { kind: 'ok', text: 'Motor direction unlocked. Press Read settings to edit it.' } as typeof escMsg;
  render();
}

function lookCard(): string {
  const cur = document.body.dataset.theme ?? 'dark';
  return `<div class="card"><h3>Look</h3><div class="theme-pick">${THEMES.map(([id, l]) => `<button class="${id === cur ? 'on' : ''}" data-theme-pick="${id}">${l}</button>`).join('')}</div>
    <p class="muted small-text">Only changes how the app looks on this device.</p></div>`;
}
function wireLook() {
  document.querySelectorAll<HTMLElement>('[data-theme-pick]').forEach((b) => (b.onclick = () => {
    setPref('theme', b.dataset.themePick);
    applyTheme(b.dataset.themePick);
    document.querySelectorAll<HTMLElement>('[data-theme-pick]').forEach((x) => x.classList.toggle('on', x === b));
  }));
}

async function init() {
  applyTheme();
  document.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement | null)?.closest?.('[data-unlock]') as HTMLElement | null;
    if (b) void unlockFromProfile(b.dataset.unlock!);
  });
  myQuad = (await window.omni.profileGet().catch(() => undefined))?.profile;
  window.omni.onCatalogUpdated(() => {
    pa.status = undefined;
    if (activeTab === 'build' || activeTab === 'build3d') render();
  });
  $('connect-btn').addEventListener('click', onConnectClick);
  $('mode').addEventListener('change', onModeChange);
  void window.omni.quadsList().then(setPracticeOptions).catch(() => undefined);
  document.addEventListener('paste', onWiringPaste);
  window.omni.onUpdateAvailable((info) => {
    $('update-text').textContent = `Update ${info.version} available`;
    $('update-banner').hidden = false;
  });
  window.omni.onUpdateProgress((p) => {
    const bar = $('update-progress') as HTMLProgressElement;
    bar.hidden = false;
    bar.value = p.percent;
    $('update-text').textContent = `Downloading update… ${Math.floor(p.percent)}% (${Math.round(p.transferred / 1048576)} of ${Math.round(p.total / 1048576)} MB). The app restarts to install when done.`;
  });
  window.omni.onUpdateError((m) => {
    $('update-text').textContent = `Update problem: ${m}`;
    ($('update-btn') as HTMLButtonElement).disabled = false;
  });
  $('update-btn').addEventListener('click', async () => {
    const btn = $('update-btn') as HTMLButtonElement;
    btn.disabled = true;
    $('update-text').textContent = 'Starting the download…';
    ($('update-progress') as HTMLProgressElement).hidden = false;
    const r = await window.omni.installUpdate();
    if (!r.ok) {
      $('update-text').textContent = r.message ?? 'The update did not start.';
      btn.disabled = false;
    }
  });
  state = await window.omni.state();
  showVersion();
  render();
  initClaude();
}

// ---------------- Claude panel (right side) ----------------

const cl: {
  status?: ClaudeStatus;
  chat: Array<{ who: 'you' | 'claude'; text: string; answer?: ClaudeAnswer; error?: string; tab?: string }>;
  streaming?: string;
  busy: boolean;
  settings: boolean;
  draft: string;
  msg?: { kind: 'ok' | 'stop'; text: string };
  added: Record<string, string>;
} = { chat: [], busy: false, settings: false, draft: '', added: {} };

const usd = (n: number) => `$${n < 0.1 && n > 0 ? n.toFixed(3) : n.toFixed(2)}`;

/** What's on screen, as text for Claude: the tab's words plus the values in its boxes. */
function screenText(): string {
  const root = $('content');
  const parts = [root.innerText];
  const fields: string[] = [];
  root.querySelectorAll('input, select, textarea').forEach((el) => {
    const f = el as HTMLInputElement;
    if (f.type === 'password' || f.type === 'hidden' || fields.length >= 300) return;
    const label = f.closest('label')?.textContent?.trim() || f.getAttribute('aria-label') || f.name || f.id || f.dataset.name || '';
    const v = f.type === 'checkbox' ? (f.checked ? 'on' : 'off') : f.value;
    if (label || v) fields.push(`${label.slice(0, 60)}: ${String(v).slice(0, 120)}`);
  });
  if (fields.length) parts.push('Values in the boxes on screen:\n' + fields.join('\n'));
  const banner = document.getElementById('practice-banner');
  if (banner && !banner.hidden) parts.unshift(`(Practice mode, no quad connected) ${banner.innerText}`);
  parts.unshift(`Connection: ${state.mode}${state.port ? ` on ${state.port}` : ''}${state.unsaved ? ', unsaved changes' : ''}`);
  return parts.join('\n\n');
}

/** Claude's text as safe HTML: paragraphs, **bold**, `code`, and code blocks (cli blocks get a button). */
function claudeHtml(text: string, cli: string[][], key: number): string {
  let blockNo = 0;
  return text
    .split(/(```[a-z]*\n[\s\S]*?```)/g)
    .map((chunk) => {
      const m = chunk.match(/^```([a-z]*)\n([\s\S]*?)```$/);
      if (m) {
        const lines = m[2].split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
        const isCli = cli.some((b) => b.length && b.every((l) => lines.includes(l)));
        const btn = isCli ? `<button class="small" data-cli="${key}:${blockNo++}">Put in CLI box</button>` : '';
        return `<pre class="mono">${esc(m[2].trimEnd())}</pre>${btn}`;
      }
      return chunk
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map((p) => `<p>${esc(p).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>')}</p>`)
        .join('');
    })
    .join('');
}

function partCardHtml(p: { id: string; part: ClaudePart }): string {
  const x = p.part;
  const specs = Object.entries(x.specs).map(([k, v]) => `${esc(k.replace(/_/g, ' '))}: ${esc(String(v))}`).join(', ');
  const price = x.links?.[0]?.priceUsd ? ` about $${x.links[0].priceUsd[0]}` : '';
  const done = cl.added[p.id];
  return `<div class="part-card"><b>${esc(x.brand)} ${esc(x.model)}</b> <span class="muted">(${esc(x.category)})</span>
    ${x.weightG ? `<div>${x.weightG} g</div>` : ''}${specs ? `<div class="muted">${specs}</div>` : ''}
    ${x.notes ? `<div>${esc(x.notes.replace(/ \(Added from the Claude panel [^)]*\)$/, ''))}</div>` : ''}
    <div class="muted">Numbers from: ${esc(x.source)}${x.links?.length ? `<br>Amazon:${price} ${esc(x.links[0].url)}` : ''}</div>
    ${done ? `<div class="ok">${esc(done)}</div>` : `<button class="small" data-addpart="${esc(p.id)}">Add to my parts list</button>`}
    <div class="muted small">Not checked by hand yet. It shows up in Build &amp; Parts and the 3D Build.</div></div>`;
}

function renderClaude() {
  const host = document.getElementById('claude-panel');
  if (!host) return;
  const s = cl.status;
  if (!s) {
    host.innerHTML = '<p class="muted">Loading…</p>';
    return;
  }
  const msg = cl.msg ? `<div class="${cl.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(cl.msg.text)}</div>` : '';
  if (!s.hasKey || cl.settings) {
    host.innerHTML = `${msg}
      ${s.hasKey ? '' : `<p>To ask Claude, add your own Claude API key. You pay Anthropic for what you use, usually a few cents a question.</p>
      <p class="muted">Get one at console.anthropic.com, under API keys. It starts with sk-ant-.</p>`}
      ${s.canEncrypt ? '' : '<div class="problem stop">Windows can\'t lock the key on this PC, so it can\'t be saved.</div>'}
      <label class="stack">API key<input id="cl-key" type="password" autocomplete="off" placeholder="${s.hasKey ? 'Saved (paste a new one to replace it)' : 'sk-ant-…'}"></label>
      <button id="cl-key-save">${s.hasKey ? 'Replace key' : 'Save key'}</button>
      <p class="muted small">The key is locked with your Windows account and kept only on this PC. It is never shown again, sent anywhere but Anthropic, or put in bug reports.</p>
      <label class="stack">Monthly limit (USD)<input id="cl-cap" type="number" min="0" max="200" step="1" value="${s.spend.capUsd}"></label>
      <button id="cl-cap-save">Set limit</button>
      <p class="muted small">This month so far: ${usd(s.spend.usd)}. Claude stops answering at the limit.</p>
      ${s.hasKey ? '<button id="cl-key-clear">Remove key</button> <button id="cl-settings-done">Done</button>' : ''}`;
    wireClaude();
    return;
  }
  const chat = cl.chat
    .map((m, i) => {
      if (m.who === 'you') return `<div class="cl-you">${esc(m.text)}<div class="muted small">about the ${esc(m.tab ?? '')} screen</div></div>`;
      if (m.error) return `<div class="problem stop">${esc(m.error)}</div>`;
      const a = m.answer!;
      return `<div class="cl-claude">${claudeHtml(a.text, a.cli, i)}${a.proposals.map(partCardHtml).join('')}
        ${a.note ? `<div class="problem">${esc(a.note)}</div>` : ''}<div class="muted small">Cost ${usd(a.costUsd)}</div></div>`;
    })
    .join('');
  const live = cl.busy ? `<div class="cl-claude">${cl.streaming ? claudeHtml(cl.streaming, [], -1) : '<p class="muted">Thinking…</p>'}</div>` : '';
  host.innerHTML = `
    <div class="cl-chat" id="cl-chat">${chat || '<p class="muted">Ask about anything on screen, like "what does this do?", "is this OK for my quad?", or "find me a 1300mAh 6S pack". Claude sees the screen you are on and can search the web.</p>'}${live}</div>
    ${msg}
    <textarea id="cl-q" rows="3" placeholder="Ask about this screen… (Ctrl+Enter)" ${cl.busy ? 'disabled' : ''}></textarea>
    <div class="cl-row">${cl.busy ? '<button id="cl-stop">Stop</button>' : '<button id="cl-ask" class="primary">Ask</button>'}
      <button id="cl-new" ${cl.busy || !cl.chat.length ? 'disabled' : ''}>New chat</button></div>
    <div class="muted small cl-foot">This month ${usd(s.spend.usd)} of ${usd(s.spend.capUsd)} · <a href="#" id="cl-settings">Settings</a><br>
      Claude only suggests. It can't change your quad.</div>`;
  const q = document.getElementById('cl-q') as HTMLTextAreaElement | null;
  if (q) q.value = cl.draft;
  const c = document.getElementById('cl-chat');
  if (c) c.scrollTop = c.scrollHeight;
  wireClaude();
}

function wireClaude() {
  const on = (id: string, f: () => void) => document.getElementById(id)?.addEventListener('click', (e) => (e.preventDefault(), f()));
  const guard = async (f: () => Promise<void>) => {
    cl.msg = undefined;
    try {
      await f();
    } catch (e) {
      cl.msg = { kind: 'stop', text: String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') };
    }
    renderClaude();
  };
  on('cl-key-save', () => guard(async () => {
    const k = (document.getElementById('cl-key') as HTMLInputElement).value;
    cl.status = await window.omni.claudeSetKey(k);
    cl.settings = false;
    cl.msg = { kind: 'ok', text: 'Key saved and locked.' };
  }));
  on('cl-key-clear', () => guard(async () => {
    if (!confirm('Remove your Claude API key from this PC?')) return;
    cl.status = await window.omni.claudeClearKey();
    cl.msg = { kind: 'ok', text: 'Key removed.' };
  }));
  on('cl-cap-save', () => guard(async () => {
    cl.status = await window.omni.claudeSetCap(Number((document.getElementById('cl-cap') as HTMLInputElement).value));
    cl.msg = { kind: 'ok', text: `Monthly limit set to ${usd(cl.status.spend.capUsd)}.` };
  }));
  on('cl-settings', () => ((cl.settings = true), (cl.msg = undefined), renderClaude()));
  on('cl-settings-done', () => ((cl.settings = false), (cl.msg = undefined), renderClaude()));
  on('cl-new', () => guard(async () => {
    await window.omni.claudeReset();
    cl.chat = [];
    cl.added = {};
  }));
  on('cl-stop', () => void window.omni.claudeStop());
  on('cl-ask', () => void askClaude());
  const q = document.getElementById('cl-q') as HTMLTextAreaElement | null;
  q?.addEventListener('input', () => (cl.draft = q.value));
  q?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      void askClaude();
    }
  });
  document.querySelectorAll<HTMLButtonElement>('#claude-panel [data-cli]').forEach((b) =>
    b.addEventListener('click', () => {
      const [i, n] = b.dataset.cli!.split(':').map(Number);
      const block = cl.chat[i]?.answer?.cli[n];
      if (!block) return;
      cliPending = [...block];
      cliPendingFrom = 'Claude';
      activeTab = 'cli';
      render();
    }),
  );
  document.querySelectorAll<HTMLButtonElement>('#claude-panel [data-addpart]').forEach((b) =>
    b.addEventListener('click', () => guard(async () => {
      const id = b.dataset.addpart!;
      const p = await window.omni.claudeAddPart(id);
      cl.added[id] = `Added ${p.brand} ${p.model} to your parts list.`;
    })),
  );
}

async function askClaude() {
  const question = cl.draft.trim();
  if (!question || cl.busy) return;
  const tab = (TABS.find((t) => t !== 'sep' && t.id === activeTab) as { label: string } | undefined)?.label ?? activeTab;
  cl.chat.push({ who: 'you', text: question, tab });
  cl.draft = '';
  cl.busy = true;
  cl.streaming = '';
  cl.msg = undefined;
  renderClaude();
  try {
    const answer = await window.omni.claudeAsk({ question, tab, screen: screenText() });
    cl.chat.push({ who: 'claude', text: answer.text, answer });
  } catch (e) {
    cl.chat.push({ who: 'claude', text: '', error: String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
  }
  cl.busy = false;
  cl.streaming = undefined;
  cl.status = await window.omni.claudeStatus().catch(() => cl.status);
  renderClaude();
}

let streamPaint = 0;
async function initClaude() {
  window.omni.onClaudeDelta((t) => {
    if (!cl.busy) return;
    cl.streaming = (cl.streaming ?? '') + t;
    if (!streamPaint) streamPaint = window.setTimeout(() => ((streamPaint = 0), renderClaude()), 120);
  });
  try {
    cl.status = await window.omni.claudeStatus();
  } catch (e) {
    cl.msg = { kind: 'stop', text: String((e as Error)?.message ?? e) };
  }
  applyClaudeShown();
  renderClaude();
}

/** The Claude panel is off by default; the Home tab turns it on. Hidden panel = no column. */
const claudeOn = () => cl.status?.enabled === true;
function applyClaudeShown() {
  document.body.classList.toggle('no-claude', !claudeOn());
}
async function setClaudeOn(on: boolean) {
  cl.status = await window.omni.claudeSetEnabled(on);
  applyClaudeShown();
  renderClaude();
  render();
}

function claudeHomeCard(): string {
  const s = cl.status;
  if (!s) return '';
  return `<div class="card"><h3>Claude panel</h3>
    ${s.enabled
      ? `<p>On. Ask questions in the panel on the right${s.hasKey ? '' : ' (add your Anthropic API key there first)'}. It only uses your API credit when you ask something.</p><p><button id="claude-off">Turn off Claude panel</button></p>`
      : `<p class="muted">Optional helper that answers questions about what's on screen, suggests CLI lines and finds parts. It uses your own Anthropic API key (billed by Anthropic, with a monthly cap you set). Off until you turn it on${s.hasKey ? '; your saved key is kept' : ''}.</p><p><button id="claude-on" class="primary">Turn on Claude panel</button></p>`}</div>`;
}

init();

// ---------------- Firmware Flasher (mirrors Configurator's Firmware Flasher tab) ----------------

const fwState: {
  status?: FwStatus;
  targets?: string[];
  board: string;
  releases?: Array<{ release: string; label?: string }>;
  release: string;
  opts?: Awaited<ReturnType<Window['omni']['fwOptions']>>;
  chosen: Set<string>;
  loaded?: FwLoaded;
  ticked: boolean;
  wholeChip: boolean;
  progress?: { stage: string; percent: number; text: string };
  working: boolean;
  msg?: { kind: 'ok' | 'stop'; text: string };
  flashed?: { backup?: string };
  restored?: { applied: number; errors: string[] };
  autoTried?: boolean;
} = { board: '', release: '', chosen: new Set(), ticked: false, wholeChip: false, working: false };

const fwErr = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

async function firmwareTab(): Promise<string> {
  const s = (fwState.status = await window.omni.fwStatus());
  if (!fwState.board && s.board) fwState.board = s.board;
  if (!fwState.targets) window.omni.fwTargets().then((t) => { fwState.targets = t; if (activeTab === 'firmware') render(); }).catch((e) => { fwState.msg = { kind: 'stop', text: `Couldn't reach the Betaflight build server: ${fwErr(e)}. You can still flash a .hex file.` }; if (activeTab === 'firmware') render(); });
  const msg = fwState.msg ? `<div class="${fwState.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(fwState.msg.text)}</div>` : '';
  const dis = fwState.working || s.busy ? 'disabled' : '';
  const now = `<div class="card"><h3>Your board</h3>
    ${s.practice ? '<div class="problem stop">Practice mode can\'t flash. Stop practice and connect the real quad.</div>' : ''}
    <table class="kv"><tr><td>Board</td><td>${s.board ? esc(s.board) : '<span class="muted">connect in Betaflight mode to read it</span>'}</td></tr>
    <tr><td>Firmware now</td><td>${s.firmware ? esc(s.firmware) : '<span class="muted">unknown</span>'}</td></tr>
    <tr><td>Bootloader (DFU)</td><td>${s.dfu ? '<b>a board is in bootloader mode right now</b>' : '<span class="muted">none plugged in (normal)</span>'}</td></tr></table>
    <p class="muted small-text">You don't need to flash to use the app. Flash only to change Betaflight version or build options. Your quad runs 4.5, which the whole app is built for.</p></div>`;

  const boards = fwState.targets ? `<datalist id="fw-boards">${fwState.targets.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>` : '';
  const relOpts = (fwState.releases ?? []).map((r) => `<option value="${esc(r.release)}" ${r.release === fwState.release ? 'selected' : ''}>${esc(r.release)}${r.label ? ` [${esc(r.label)}]` : ''}</option>`).join('');
  const pick = `<div class="card"><h3>1. Choose firmware</h3>
    <div class="fw-row"><label>Board<input id="fw-board" list="fw-boards" value="${esc(fwState.board)}" placeholder="${fwState.targets ? 'Type to search, e.g. SPEEDYBEEF405V4' : 'Loading board list…'}" ${dis}></label>${boards}
    <label>Version<select id="fw-release" ${dis || !fwState.releases ? 'disabled' : ''}><option value="">${fwState.releases ? 'Pick a 4.5 release' : 'Pick a board first'}</option>${relOpts}</select></label></div>
    ${s.board && fwState.board && fwState.board !== s.board ? `<div class="problem">Your connected board is ${esc(s.board)}, not ${esc(fwState.board)}.</div>` : ''}
    ${fwOptionsHtml(dis)}
    <p><button id="fw-online" class="primary" ${dis || !fwState.opts ? 'disabled' : ''}>Load firmware [Online]</button>
    <button id="fw-local" ${dis}>Load firmware [Local]</button></p></div>`;

  const ld = fwState.loaded;
  const flashCard = ld ? `<div class="card"><h3>2. Flash</h3>
    <p>Loaded <b>${esc(ld.name)}</b> (${Math.round(ld.bytes / 1024)} KB, checksum OK).</p>
    ${ld.checks.map((c) => `<div class="${c.level === 'stop' ? 'problem stop' : 'problem'}">${esc(c.text)}</div>`).join('')}
    <label class="chk"><input type="checkbox" id="fw-whole" ${fwState.wholeChip ? 'checked' : ''} ${dis}> Full chip erase <span class="muted small-text">(also wipes the settings area; the app still restores your backup afterwards. Leave off unless asked.)</span></label>
    ${ld.checks.some((c) => c.level === 'warn') ? `<label class="chk"><input type="checkbox" id="fw-tick" ${fwState.ticked ? 'checked' : ''} ${dis}> I've read the warnings above</label>` : ''}
    <p class="muted small-text">What happens: the app backs up your settings (diff all), restarts the board into its bootloader, erases, writes, reads everything back to check it, and restarts the board. Don't unplug USB until it says done.</p>
    <p><button id="fw-flash" class="danger" ${dis || ld.checks.some((c) => c.level === 'stop') || (ld.checks.some((c) => c.level === 'warn') && !fwState.ticked) ? 'disabled' : ''}>Flash firmware</button>
    ${fwState.working ? '<button id="fw-stop">Stop</button>' : ''}</p>
    ${fwState.progress ? `<progress max="100" value="${fwState.progress.percent}"></progress><div class="small-text">${esc(fwState.progress.text)}</div>` : ''}</div>` : '';

  const after = fwState.flashed || s.lastBackup ? `<div class="card"><h3>3. Put your settings back</h3>
    <ol class="small-text"><li>Unplug USB. Plug the <b>battery in first</b>, then USB.</li><li>Press Connect (Betaflight mode).</li><li>Press Restore. Your settings from ${esc(s.lastBackup?.path ?? fwState.flashed?.backup ?? 'the backup')} go back in, without saving.</li><li>Check the tabs, then Save.</li></ol>
    <p><button id="fw-restore" class="primary" ${dis || state.mode !== 'betaflight' ? 'disabled' : ''}>Restore my settings</button>
    ${fwState.restored ? `<button id="fw-save" ${state.unsaved ? '' : 'disabled'}>Save</button>` : ''}</p>
    ${fwState.restored ? `<div class="${fwState.restored.errors.length ? 'problem' : 'ok'}">Put back ${fwState.restored.applied} lines${fwState.restored.errors.length ? `. These were refused:<br>${fwState.restored.errors.slice(0, 12).map(esc).join('<br>')}` : '. Nothing refused.'} Not saved yet.</div>` : ''}</div>` : '';

  return `<h2>Firmware Flasher</h2>${msg}${now}${pick}${flashCard}${after}`;
}

function fwOptionsHtml(dis: string): string {
  const o = fwState.opts;
  if (!o) return '';
  if (!o.detail.cloudBuild) return '<p class="muted small-text">This release is a ready-made build for the board, so there are no options to pick.</p>';
  const groups: Array<[string, string, boolean]> = [['radioProtocols', 'Radio protocol', true], ['telemetryProtocols', 'Telemetry', false], ['osdProtocols', 'OSD', true], ['motorProtocols', 'Motor protocol', true], ['generalOptions', 'Other options', false]];
  const radio = o.groups.radioProtocols?.find((x) => fwState.chosen.has(x.value))?.value ?? '';
  const telemetryBuiltIn = ['USE_SERIALRX_CRSF', 'USE_SERIALRX_FPORT', 'USE_SERIALRX_GHST', 'USE_SERIALRX_JETIEXBUS'].includes(radio);
  return `<div class="fw-opts"><p class="muted small-text">${o.fromFc ? 'Options copied from what your FC was built with.' : 'The app could not read what your FC was built with, so it picked your setup: ELRS (CRSF), analog OSD and DShot. Check them.'}</p>
    ${groups
      .map(([key, label, one]) => {
        const list = o.groups[key] ?? [];
        if (!list.length) return '';
        if (key === 'telemetryProtocols' && telemetryBuiltIn) return `<div class="fw-row"><b>${label}</b> <span class="muted small-text">built into ${esc(radio.replace('USE_SERIALRX_', ''))}</span></div>`;
        if (one) return `<div class="fw-row"><label>${label}<select data-fwone="${key}" ${dis}><option value="">None</option>${list.map((x) => `<option value="${esc(x.value)}" ${fwState.chosen.has(x.value) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></div>`;
        return `<div class="fw-row"><b>${label}</b><div class="fw-checks">${list.map((x) => `<label class="chk"><input type="checkbox" data-fwopt="${esc(x.value)}" ${fwState.chosen.has(x.value) ? 'checked' : ''} ${dis}> ${esc(x.name)}</label>`).join('')}</div></div>`;
      })
      .join('')}</div>`;
}

function wireFirmware() {
  if (activeTab !== 'firmware') return;
  const guard = (f: () => Promise<void>) => async () => {
    fwState.msg = undefined;
    try {
      await f();
    } catch (e) {
      fwState.msg = { kind: 'stop', text: fwErr(e) };
    }
    fwState.working = false;
    render();
  };
  const board = document.getElementById('fw-board') as HTMLInputElement | null;
  board?.addEventListener('change', guard(async () => {
    fwState.board = board.value.trim().toUpperCase();
    fwState.releases = undefined;
    fwState.release = '';
    fwState.opts = undefined;
    if (fwState.board) fwState.releases = await window.omni.fwReleases(fwState.board);
    if (fwState.releases && !fwState.releases.length) fwState.msg = { kind: 'stop', text: `No Betaflight 4.5 builds for ${fwState.board}.` };
  }));
  if (board && fwState.board && !fwState.releases && !fwState.autoTried && fwState.targets?.includes(fwState.board)) {
    fwState.autoTried = true;
    board.dispatchEvent(new Event('change'));
  }
  const rel = document.getElementById('fw-release') as HTMLSelectElement | null;
  rel?.addEventListener('change', guard(async () => {
    fwState.release = rel.value;
    fwState.opts = undefined;
    if (!fwState.release) return;
    fwState.opts = await window.omni.fwOptions(fwState.board, fwState.release);
    fwState.chosen = new Set(fwState.opts.chosen);
  }));
  document.querySelectorAll<HTMLSelectElement>('[data-fwone]').forEach((sel) =>
    sel.addEventListener('change', () => {
      for (const x of fwState.opts?.groups[sel.dataset.fwone!] ?? []) fwState.chosen.delete(x.value);
      if (sel.value) fwState.chosen.add(sel.value);
      render();
    }),
  );
  document.querySelectorAll<HTMLInputElement>('[data-fwopt]').forEach((c) => c.addEventListener('change', () => (c.checked ? fwState.chosen.add(c.dataset.fwopt!) : fwState.chosen.delete(c.dataset.fwopt!))));
  document.getElementById('fw-online')?.addEventListener('click', () => {
    fwState.working = true;
    fwState.progress = undefined;
    render();
    guard(async () => {
      fwState.loaded = await window.omni.fwCloudBuild(fwState.board, fwState.release, [...fwState.chosen]);
      fwState.ticked = false;
    })();
  });
  document.getElementById('fw-local')?.addEventListener('click', guard(async () => {
    const r = await window.omni.fwLoadFile();
    if (r) {
      fwState.loaded = r;
      fwState.ticked = false;
    }
  }));
  const tick = document.getElementById('fw-tick') as HTMLInputElement | null;
  tick?.addEventListener('change', () => ((fwState.ticked = tick.checked), render()));
  const whole = document.getElementById('fw-whole') as HTMLInputElement | null;
  whole?.addEventListener('change', () => (fwState.wholeChip = whole.checked));
  document.getElementById('fw-flash')?.addEventListener('click', () => {
    const ld = fwState.loaded!;
    if (!confirm(`Flash ${ld.name} to your flight controller?\n\nThe app backs up your settings first, then the board restarts into its bootloader and is rewritten. Keep USB plugged in until it says done.`)) return;
    fwState.working = true;
    fwState.progress = { stage: 'backup', percent: 0, text: 'Starting' };
    fwState.restored = undefined;
    render();
    guard(async () => {
      const r = await window.omni.fwFlash({ wholeChip: fwState.wholeChip, acceptWarnings: fwState.ticked });
      state = r.state;
      fwState.flashed = { backup: r.backup };
      fwState.loaded = undefined;
      fwState.msg = { kind: 'ok', text: `Flashed and checked (${Math.round(r.bytes / 1024)} KB). Now put your settings back below.` };
    })();
  });
  document.getElementById('fw-stop')?.addEventListener('click', () => void window.omni.fwStop());
  document.getElementById('fw-restore')?.addEventListener('click', () => {
    if (!confirm('Put your settings from the backup back on the flight controller? Nothing is saved until you press Save.')) return;
    fwState.working = true;
    render();
    guard(async () => {
      const r = await window.omni.fwRestore();
      state = r.state;
      fwState.restored = { applied: r.applied, errors: r.errors };
    })();
  });
  document.getElementById('fw-save')?.addEventListener('click', guard(async () => {
    if (!confirm('Save the restored settings? The FC restarts.')) return;
    const r = await window.omni.run('save', true);
    state = r.state;
    fwState.msg = { kind: 'ok', text: 'Saved. The FC restarts; connect again to check everything.' };
    fwState.flashed = undefined;
    fwState.restored = undefined;
  }));
}

window.omni.onEscFwProgress?.((p) => {
  escFw.progress = p;
  const bar = document.getElementById('escfw-bar') as HTMLProgressElement | null;
  if (bar && activeTab === 'esc') {
    bar.value = p.percent;
    const t = document.getElementById('escfw-text');
    if (t) t.textContent = `ESC ${p.esc + 1}: ${p.text}`;
  } else if (activeTab === 'esc') render();
});
window.omni.onFwProgress?.((p) => {
  fwState.progress = p;
  const bar = document.querySelector<HTMLProgressElement>('#content progress');
  if (bar && activeTab === 'firmware') {
    bar.value = p.percent;
    const t = bar.nextElementSibling;
    if (t) t.textContent = p.text;
  } else if (activeTab === 'firmware') render();
});

// ---- Radio tab (EdgeTX over USB Storage) ----
interface RadioSwitchR { id: string; kind: '2pos' | '3pos' | 'momentary'; name?: string }
interface RadioStateR { connected: boolean; root?: string; radio?: { board?: string; boardName: string; semver?: string; currentModel?: string; switches: RadioSwitchR[]; switchesKnown: boolean; internalElrs?: boolean }; models?: Array<{ file: string; name: string; current: boolean }> }
interface CrossR { rows: Array<{ ch: number; aux: number; source: string; uses: string[]; positions?: Array<{ label: string; us: number; active: string[] }> }>; problems: Array<{ level: 'stop' | 'warn' | 'info'; text: string }> }
interface ModelViewR {
  name: string;
  mixes: Array<{ index: number; ch: number; src: string; label: string; weight: number; when: string; stick: boolean }>;
  inputs: Array<{ index: number; name: string; src: string; weight: number; expo: number | undefined; custom: boolean }>;
  timers: Array<{ index: number; name: string; start: number; startLabel: string; swtch: string; swLabel: string }>;
  modules: Array<{ index: number; where: string; type: string; isElrs: boolean; channels: string }>;
  sources: Array<{ id: string; label: string }>;
  switchPositions: Array<{ id: string; label: string }>;
  cross: CrossR;
}
type RadioEdit =
  | { kind: 'mixSource'; mix: number; src: string }
  | { kind: 'addMix'; ch: number; src: string }
  | { kind: 'removeMix'; mix: number }
  | { kind: 'inputWeight'; input: number; weight: number }
  | { kind: 'inputExpo'; input: number; expo: number }
  | { kind: 'timerSwitch'; timer: number; swtch: string }
  | { kind: 'timerStart'; timer: number; seconds: number }
  | { kind: 'modelName'; name: string };
interface RadioLinks { source: string; aux: Array<{ modeId: number; channel: number; start: number; end: number }>; vtx: Array<{ auxChannel: number; start: number; end: number; power: number }>; modeNames: Record<number, string> }
interface RadioPreviewR { errors: string[]; warnings: string[]; lines: string[]; notes: string[]; problems: CrossR['problems'] }

const radioUi: {
  st: RadioStateR;
  loaded: boolean;
  file?: string;
  text?: string;
  view?: ModelViewR;
  links?: RadioLinks;
  edits: RadioEdit[];
  preview?: RadioPreviewR;
  msg?: { kind: 'ok' | 'warn' | 'stop' | 'info'; html: string };
  busy: boolean;
  backups?: string[];
  pad: boolean;
  padRaf?: number;
  unlockSticks?: boolean;
} = { st: { connected: false }, loaded: false, edits: [], busy: false, pad: false };

async function radioRefreshModel() {
  if (!radioUi.st.connected || !radioUi.file) return;
  radioUi.links ??= await window.omni.radioFcLinks();
  const r = await window.omni.radioModel(radioUi.file, radioUi.links);
  radioUi.text = r.text;
  radioUi.view = r.view;
  radioUi.edits = [];
  radioUi.preview = undefined;
}

async function radioConnect(pickFolder: boolean): Promise<boolean> {
  radioUi.busy = true;
  radioUi.msg = undefined;
  try {
    const r = await window.omni.radioConnect(pickFolder);
    radioUi.st = r.state;
    if (!r.ok) {
      if (r.message) radioUi.msg = { kind: 'stop', html: esc(r.message) };
      return false;
    }
    radioUi.file = radioUi.st.models?.find((m) => m.current)?.file ?? radioUi.st.models?.[0]?.file;
    radioUi.links = undefined;
    await radioRefreshModel();
    return true;
  } finally {
    radioUi.busy = false;
  }
}

async function radioDisconnect() {
  radioUi.st = await window.omni.radioDisconnect();
  radioUi.view = undefined;
  radioUi.text = undefined;
  radioUi.edits = [];
  radioUi.preview = undefined;
  radioUi.msg = undefined;
}

/** Applies the pending edits to the view so the screen shows what will be written. */
function radioPendingView(): ModelViewR | undefined {
  const v = radioUi.view;
  if (!v) return undefined;
  const out: ModelViewR = JSON.parse(JSON.stringify(v));
  const label = (id: string) => v.sources.find((s) => s.id === id)?.label ?? id;
  for (const e of radioUi.edits) {
    if (e.kind === 'mixSource') {
      const m = out.mixes.find((x) => x.index === e.mix);
      if (m) Object.assign(m, { src: e.src, label: label(e.src) });
    } else if (e.kind === 'inputWeight') out.inputs[e.input].weight = e.weight;
    else if (e.kind === 'inputExpo') out.inputs[e.input].expo = e.expo;
    else if (e.kind === 'timerStart') {
      const t = out.timers.find((x) => x.index === e.timer);
      if (t) t.start = e.seconds;
    } else if (e.kind === 'timerSwitch') {
      const t = out.timers.find((x) => x.index === e.timer);
      if (t) t.swtch = e.swtch;
    } else if (e.kind === 'modelName') out.name = e.name;
  }
  return out;
}

function radioSetEdit(e: RadioEdit) {
  const same = (x: RadioEdit) =>
    x.kind === e.kind &&
    ((x.kind === 'mixSource' && e.kind === 'mixSource' && x.mix === e.mix) ||
      ((x.kind === 'inputWeight' || x.kind === 'inputExpo') && (e.kind === 'inputWeight' || e.kind === 'inputExpo') && x.input === e.input) ||
      ((x.kind === 'timerStart' || x.kind === 'timerSwitch') && (e.kind === 'timerStart' || e.kind === 'timerSwitch') && x.timer === e.timer) ||
      (x.kind === 'modelName' && e.kind === 'modelName'));
  radioUi.edits = radioUi.edits.filter((x) => !same(x));
  const v = radioUi.view!;
  const unchanged =
    (e.kind === 'mixSource' && v.mixes.find((m) => m.index === e.mix)?.src === e.src) ||
    (e.kind === 'inputWeight' && v.inputs[e.input].weight === e.weight) ||
    (e.kind === 'inputExpo' && (v.inputs[e.input].expo ?? 0) === e.expo) ||
    (e.kind === 'timerStart' && v.timers.find((t) => t.index === e.timer)?.start === e.seconds) ||
    (e.kind === 'timerSwitch' && v.timers.find((t) => t.index === e.timer)?.swtch === e.swtch) ||
    (e.kind === 'modelName' && v.name === e.name);
  if (!unchanged) radioUi.edits.push(e);
  radioUi.preview = undefined;
}

const problemList = (ps: CrossR['problems']) => ps.map((p) => `<div class="problem ${p.level}">${esc(p.text)}</div>`).join('');

function radioCrossHtml(c: CrossR): string {
  const src = radioUi.links?.source ?? 'none';
  const head = src === 'none'
    ? '<p class="muted">No Betaflight settings to compare with yet. Connect the quad once (that makes a backup), then come back.</p>'
    : `<p class="muted small-text">Betaflight modes from ${esc(src)}. AUX1 is radio CH5, AUX2 is CH6, and so on.${liveOn ? ' Flip a switch: the position it is in lights up.' : ''}</p>`;
  const rows = c.rows
    .map((r) => `<tr><td>CH${r.ch + 1}</td><td>AUX${r.aux}</td><td>${esc(r.source)}</td><td>${r.uses.length ? esc(r.uses.join(', ')) : '<span class="muted">not used</span>'}</td>
      <td>${r.positions ? r.positions.map((p) => `<span class="rpos" data-rch="${r.ch}" data-us="${p.us}"><b>${esc(p.label)}</b> ${p.us}: ${p.active.length ? esc(p.active.join(', ')) : '<span class="muted">nothing on</span>'}</span>`).join('') : '<span class="muted">see the mixes</span>'}</td></tr>`)
    .join('');
  return `${head}<table class="grid radio-cross"><tr><th>Radio</th><th>Betaflight</th><th>Comes from</th><th>Betaflight uses it for</th><th>Each switch position</th></tr>${rows}</table>${problemList(c.problems)}`;
}

function radioTab(): string {
  const s = radioUi.st;
  const msg = radioUi.msg ? `<div class="problem ${radioUi.msg.kind}">${radioUi.msg.html}</div>` : '';
  if (!s.connected) {
    return `<h2>Radio</h2>${msg}
      <div class="card"><h3>Connect your radio</h3>
      <ol class="steps"><li>Turn the radio on.</li><li>Plug the USB cable into the radio and the PC.</li><li>On the radio screen pick <b>USB Storage (SD)</b>.</li><li>Click <b>Connect radio</b>. The app finds the radio's SD card by itself.</li></ol>
      <p><button id="radio-connect" class="primary" ${radioUi.busy ? 'disabled' : ''}>${radioUi.busy ? 'Looking…' : 'Connect radio'}</button> <button id="radio-pick" ${radioUi.busy ? 'disabled' : ''}>Pick the drive myself…</button></p>
      <p class="muted small-text">Works with EdgeTX 2.6 or newer: RadioMaster TX12, Zorro, Boxer, Pocket, MT12, GX12, TX16S, Jumper T-Pro, T-Lite, T20, T14, T15, BetaFPV LiteRadio 3 Pro and other EdgeTX radios. It reads the same files EdgeTX Companion does. Nothing is written to the radio unless you press Write and confirm.</p></div>
      ${radioJoystickCard()}${radioElrsCard(undefined)}`;
  }
  const r = s.radio!;
  const v = radioPendingView();
  const models = (s.models ?? []).map((m) => `<option value="${esc(m.file)}" ${m.file === radioUi.file ? 'selected' : ''}>${esc(m.name)}${m.current ? ' (selected on the radio)' : ''}</option>`).join('');
  const top = `<div class="card"><h3>${esc(r.boardName)}${r.semver ? ` <span class="muted small-text">EdgeTX ${esc(r.semver)}</span>` : ''}</h3>
    <p>Model <select id="radio-model">${models}</select> <button id="radio-reload" class="small">Reload</button> <button id="radio-disc" class="small">Disconnect radio</button> <span class="muted small-text">SD card: ${esc(s.root ?? '')}</span></p>
    <p class="muted small-text">Switches: ${r.switches.map((x) => `${x.id} ${x.kind === 'momentary' ? 'button' : x.kind === '3pos' ? '3-pos' : '2-pos'}`).join(', ') || 'unknown'}${r.switchesKnown ? '' : ' (guessed from your models; this EdgeTX does not list them)'}</p></div>`;
  if (!v) return `<h2>Radio</h2>${msg}${top}<div class="card"><p class="muted">Loading the model…</p></div>`;
  const opts = (sel: string, list: Array<{ id: string; label: string }>) => list.map((o) => `<option value="${esc(o.id)}" ${o.id === sel ? 'selected' : ''}>${esc(o.label)}</option>`).join('') + (list.some((o) => o.id === sel) ? '' : `<option value="${esc(sel)}" selected>${esc(sel)}</option>`);
  const removed = new Set(radioUi.edits.filter((e): e is Extract<RadioEdit, { kind: 'removeMix' }> => e.kind === 'removeMix').map((e) => e.mix));
  const added = radioUi.edits.filter((e): e is Extract<RadioEdit, { kind: 'addMix' }> => e.kind === 'addMix');
  const mixRows = v.mixes
    .map((m) => {
      const ch = `CH${m.ch + 1}${m.ch >= 4 ? ` <span class="muted">AUX${m.ch - 3}</span>` : ` <span class="muted">${['Roll', 'Pitch', 'Throttle', 'Yaw'][m.ch]}</span>`}`;
      const changed = radioUi.edits.some((e) => e.kind === 'mixSource' && e.mix === m.index);
      if ((m.stick || m.ch < 4) && !radioUi.unlockSticks) return `<tr><td>${ch}</td><td>${esc(m.label)}</td><td>${m.weight}%</td><td>${esc(m.when || 'always')}</td><td class="muted small-text">stick: locked</td></tr>`;
      return `<tr class="${removed.has(m.index) ? 'rm' : ''}"><td>${ch}</td><td><select class="tune${changed ? ' changed' : ''}" data-rmix="${m.index}" ${removed.has(m.index) ? 'disabled' : ''}>${opts(m.src, v.sources)}</select></td><td>${m.weight}%</td><td>${esc(m.when || 'always')}</td>
        <td><button class="small" data-rrm="${m.index}">${removed.has(m.index) ? 'Keep' : 'Remove'}</button></td></tr>`;
    })
    .join('') + added.map((a, k) => `<tr class="added"><td>CH${a.ch + 1} <span class="muted">AUX${a.ch - 3}</span></td><td>${esc(v.sources.find((s2) => s2.id === a.src)?.label ?? a.src)}</td><td>100%</td><td>always</td><td><button class="small" data-radd-undo="${k}">Undo</button></td></tr>`).join('');
  const freeCh = Array.from({ length: 12 }, (_, i) => i + 4).filter((c) => !v.mixes.some((m) => m.ch === c && !removed.has(m.index)) && !added.some((a) => a.ch === c));
  const addRow = freeCh.length
    ? `<p>Add a channel: <select id="radio-add-ch">${freeCh.map((c) => `<option value="${c}">CH${c + 1} (AUX${c - 3})</option>`).join('')}</select> from <select id="radio-add-src">${opts(v.sources[0]?.id ?? 'SA', v.sources)}</select> <button id="radio-add" class="small">Add</button></p>`
    : '';
  const inputRows = v.inputs
    .map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.src)}</td><td><input type="number" class="tune num${radioUi.edits.some((e) => e.kind === 'inputWeight' && e.input === i.index) ? ' changed' : ''}" min="0" max="100" value="${i.weight}" data-rinw="${i.index}">%</td>
      <td>${i.custom ? '<span class="muted">custom curve</span>' : `<input type="number" class="tune num${radioUi.edits.some((e) => e.kind === 'inputExpo' && e.input === i.index) ? ' changed' : ''}" min="0" max="100" value="${i.expo ?? 0}" data-rinx="${i.index}">%`}</td></tr>`)
    .join('');
  const timerRows = v.timers
    .map((t) => `<tr><td>${esc(t.name)}</td><td><input type="number" class="tune num" min="0" max="60" value="${Math.floor(t.start / 60)}" data-rtm="${t.index}"> min <input type="number" class="tune num" min="0" max="59" value="${t.start % 60}" data-rts="${t.index}"> s</td>
      <td><select class="tune" data-rtsw="${t.index}">${opts(t.swtch, v.switchPositions)}</select></td></tr>`)
    .join('');
  const n = radioUi.edits.length;
  const pv = radioUi.preview;
  const review = n
    ? `<div class="card radio-pending"><h3>${n} change${n === 1 ? '' : 's'} not written to the radio yet</h3>
        ${pv ? '' : '<button id="radio-review" class="primary">Review changes</button>'} <button id="radio-discard">Discard</button>
        ${pv ? `<div class="radio-review"><ul>${pv.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          ${pv.errors.map((e) => `<div class="problem stop">${esc(e)}</div>`).join('')}${pv.warnings.map((e) => `<div class="problem warn">${esc(e)}</div>`).join('')}
          ${pv.notes.map((e) => `<div class="problem info">${esc(e)}</div>`).join('')}
          ${pv.errors.length ? '' : `<p class="small-text">After this change, checked against your Betaflight modes:</p>${problemList(pv.problems)}<button id="radio-write" class="primary" ${radioUi.busy ? 'disabled' : ''}>Write to radio</button>`}</div>` : ''}</div>`
    : '';
  const mods = v.modules.map((m) => `${m.where}: ${m.isElrs ? 'CRSF / ExpressLRS' : esc(m.type)} (${m.channels})`).join(' · ') || 'none set';
  return `<h2>Radio</h2>${msg}${top}
    <div class="card"><h3>Model: <input id="radio-name" class="tune${radioUi.edits.some((e) => e.kind === 'modelName') ? ' changed' : ''}" maxlength="15" value="${esc(v.name)}"></h3><p class="muted small-text">RF modules: ${mods}</p></div>
    <div class="card"><h3>Channel mapping (mixes)</h3>
      <p class="muted small-text">Which switch drives which channel. CH1-4 are the sticks and are locked unless you tick the box below. Betaflight sees CH5 as AUX1, CH6 as AUX2 and so on, so moving a switch here moves what it does on the quad.</p>
      <label class="small-text"><input type="checkbox" id="radio-unlock" ${radioUi.unlockSticks ? 'checked' : ''}> Unlock stick channels CH1-4 (only if your radio uses another channel order; a wrong stick channel makes the quad fly wrong)</label>
      <table class="grid"><tr><th>Channel</th><th>Comes from</th><th>Weight</th><th>Active</th><th></th></tr>${mixRows}</table>${addRow}</div>
    ${review}
    <div class="card"><h3>Check against Betaflight</h3>${radioCrossHtml(v.cross)}${state.mode === 'betaflight' ? liveCard('receiver') : '<p class="muted small-text">Connect the quad in Betaflight mode (radio bound and on) to see live channels here.</p>'}</div>
    <div class="card"><h3>Sticks: rates and expo on the radio</h3>
      <p class="muted small-text">With Betaflight, most pilots leave these at 100% rate and 0% expo, and set rates in Betaflight's PID Tuning tab instead.</p>
      <table class="grid"><tr><th>Input</th><th>From</th><th>Rate (weight)</th><th>Expo</th></tr>${inputRows}</table></div>
    <div class="card"><h3>Timers</h3><table class="grid"><tr><th>Timer</th><th>Countdown from</th><th>Runs when</th></tr>${timerRows}</table>
      <p class="muted small-text">0 min 0 s means it counts up. A countdown of about 3:00 to 3:30 suits a typical 5 inch 6S pack; set it to your own flight time.</p></div>
    <div class="card"><h3>Model backups</h3><p class="muted small-text">The app copies the model file here before every write.</p>
      <p>${(radioUi.backups ?? []).filter((b) => radioUi.file && b.includes(`_${radioUi.file.replace(/\.yml$/i, '')}_`)).slice(0, 8).map((b) => `<span class="rbk">${esc(b)} <button class="small" data-rrest="${esc(b)}">Put back</button></span>`).join('') || '<span class="muted">None yet for this model.</span>'}</p>
      <p><button id="radio-open-bk" class="small">Open radio backups folder</button></p></div>
    ${radioJoystickCard()}${radioElrsCard(v)}`;
}

function radioElrsCard(v: ModelViewR | undefined): string {
  const elrs = v?.modules.find((m) => m.isElrs);
  return `<div class="card"><h3>ExpressLRS settings</h3>
    <p class="muted small-text">Packet rate, power and telemetry are stored inside the ELRS module, not in the model file, so they're changed from the radio's ELRS script. ${elrs ? `This model uses the ${elrs.where.toLowerCase()} module.` : ''}</p>
    <ol class="steps">
      <li>On the radio press <b>SYS</b>, open <b>Tools</b>, pick <b>ExpressLRS</b>.</li>
      <li><b>Packet Rate</b>: 250Hz is a good start for park flying (longer range). 500Hz feels a bit sharper. For 500Hz or more the radio's serial speed must be at least 921k: <b>MDL</b> &rsaquo; External RF &rsaquo; Baud rate.</li>
      <li><b>Telem Ratio</b>: leave on Std.</li>
      <li><b>Switch Mode</b>: Wide gives every AUX channel more positions. Hybrid is the default: CH5 (ARM) is on/off only.</li>
      <li><b>TX Power</b>: Max Power 250mW and Dynamic on. The module turns power down when the quad is close.</li>
      <li><b>Bind</b>: only if the quad shows no link. With a bind phrase set on both sides, it binds by itself.</li>
    </ol>
    <p class="muted small-text">Module web page (firmware updates, bind phrase): in the ELRS script pick <b>WiFi Connectivity &rsaquo; Enable WiFi</b>, join the <b>ExpressLRS TX</b> WiFi network from this PC (password <b>expresslrs</b>), then <button id="radio-elrs-web" class="small">Open the module page</button></p></div>`;
}

function radioJoystickCard(): string {
  return `<div class="card"><h3>Live sticks and switches (radio as joystick)</h3>
    <p class="muted small-text">No quad needed. Unplug and plug the USB again and pick <b>USB Joystick (HID)</b> on the radio (this disconnects the SD card view). Move the sticks and switches.</p>
    <p><button id="radio-pad">${radioUi.pad ? 'Stop joystick view' : 'Start joystick view'}</button></p>
    ${radioUi.pad ? '<div id="radio-pad-out" class="muted">Move a stick or a switch on the radio…</div>' : ''}</div>`;
}

function radioPadLoop() {
  const out = document.getElementById('radio-pad-out');
  if (!radioUi.pad || activeTab !== 'radio' || !out) {
    radioUi.pad = activeTab === 'radio' && radioUi.pad && !!out;
    return;
  }
  const pads = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p);
  if (!pads.length) out.innerHTML = 'No joystick seen yet. Pick USB Joystick on the radio, then move a stick (Windows only shows it after the first movement).';
  else {
    const p = pads[0];
    out.innerHTML = `<div class="small-text muted">${esc(p.id)}</div>` + p.axes
      .map((a, i) => `<div class="livebar"><span class="lb-name">Axis ${i + 1}</span><div class="lb-track"><i style="width:${Math.round(((a + 1) / 2) * 100)}%"></i></div><span class="lb-val">${Math.round(1500 + a * 500)}</span></div>`)
      .join('') + `<p class="small-text">Buttons on: ${p.buttons.map((b, i) => (b.pressed ? i + 1 : 0)).filter(Boolean).join(', ') || 'none'}</p><p class="muted small-text">EdgeTX "Classic" joystick sends CH1-8 on the axes; the axis order Windows shows can differ from the channel order.</p>`;
  }
  radioUi.padRaf = requestAnimationFrame(radioPadLoop);
}

function radioLive(s: LiveSampleT) {
  document.querySelectorAll<HTMLElement>('.rpos[data-rch]').forEach((el) => {
    const v = s.channels[Number(el.dataset.rch)];
    el.classList.toggle('on', v !== undefined && Math.abs(v - Number(el.dataset.us)) < 150);
  });
}

function wireRadio() {
  if (activeTab !== 'radio') return;
  const run = (fn: () => Promise<void>) => async () => {
    try {
      await fn();
    } catch (e) {
      radioUi.msg = { kind: 'stop', html: esc(String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) };
    } finally {
      radioUi.busy = false;
      render();
    }
  };
  document.getElementById('radio-connect')?.addEventListener('click', run(async () => {
    const p = radioConnect(false);
    render();
    await p;
  }));
  document.getElementById('radio-pick')?.addEventListener('click', run(async () => void (await radioConnect(true))));
  document.getElementById('radio-disc')?.addEventListener('click', run(async () => {
    if (radioUi.edits.length && !confirm('Throw away the changes you have not written?')) return;
    await radioDisconnect();
  }));
  document.getElementById('radio-unlock')?.addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && !confirm('Unlock the stick channels CH1-4?\n\nOnly do this if your radio uses a different channel order. After writing, check on the Receiver tab that each stick moves the right bar before you arm.')) {
      (e.target as HTMLInputElement).checked = false;
      return;
    }
    radioUi.unlockSticks = on;
    radioUi.preview = undefined;
    render();
  });
  document.getElementById('radio-reload')?.addEventListener('click', run(async () => {
    radioUi.links = undefined;
    radioUi.msg = undefined;
    await radioRefreshModel();
  }));
  document.getElementById('radio-model')?.addEventListener('change', run(async () => {
    if (radioUi.edits.length && !confirm('Throw away the changes you have not written?')) return;
    radioUi.file = (document.getElementById('radio-model') as HTMLSelectElement).value;
    radioUi.msg = undefined;
    await radioRefreshModel();
  }));
  document.querySelectorAll<HTMLSelectElement>('[data-rmix]').forEach((el) => el.addEventListener('change', () => {
    radioSetEdit({ kind: 'mixSource', mix: Number(el.dataset.rmix), src: el.value });
    render();
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-rrm]').forEach((el) => el.addEventListener('click', () => {
    const mix = Number(el.dataset.rrm);
    const had = radioUi.edits.some((e) => e.kind === 'removeMix' && e.mix === mix);
    radioUi.edits = radioUi.edits.filter((e) => !((e.kind === 'removeMix' || e.kind === 'mixSource') && e.mix === mix));
    if (!had) radioUi.edits.push({ kind: 'removeMix', mix });
    radioUi.preview = undefined;
    render();
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-radd-undo]').forEach((el) => el.addEventListener('click', () => {
    const adds = radioUi.edits.filter((e) => e.kind === 'addMix');
    const gone = adds[Number(el.dataset.raddUndo)];
    radioUi.edits = radioUi.edits.filter((e) => e !== gone);
    radioUi.preview = undefined;
    render();
  }));
  document.getElementById('radio-add')?.addEventListener('click', () => {
    radioUi.edits.push({ kind: 'addMix', ch: Number((document.getElementById('radio-add-ch') as HTMLSelectElement).value), src: (document.getElementById('radio-add-src') as HTMLSelectElement).value });
    radioUi.preview = undefined;
    render();
  });
  const numIn = (sel: string, make: (el: HTMLInputElement) => RadioEdit | undefined) =>
    document.querySelectorAll<HTMLInputElement>(sel).forEach((el) => el.addEventListener('change', () => {
      const e = make(el);
      if (e) radioSetEdit(e);
      render();
    }));
  numIn('[data-rinw]', (el) => ({ kind: 'inputWeight', input: Number(el.dataset.rinw), weight: Math.round(Number(el.value)) }));
  numIn('[data-rinx]', (el) => ({ kind: 'inputExpo', input: Number(el.dataset.rinx), expo: Math.round(Number(el.value)) }));
  const timerSecs = (t: string) => Math.round(Number((document.querySelector(`[data-rtm="${t}"]`) as HTMLInputElement).value) * 60 + Number((document.querySelector(`[data-rts="${t}"]`) as HTMLInputElement).value));
  numIn('[data-rtm]', (el) => ({ kind: 'timerStart', timer: Number(el.dataset.rtm), seconds: timerSecs(el.dataset.rtm!) }));
  numIn('[data-rts]', (el) => ({ kind: 'timerStart', timer: Number(el.dataset.rts), seconds: timerSecs(el.dataset.rts!) }));
  document.querySelectorAll<HTMLSelectElement>('[data-rtsw]').forEach((el) => el.addEventListener('change', () => {
    radioSetEdit({ kind: 'timerSwitch', timer: Number(el.dataset.rtsw), swtch: el.value });
    render();
  }));
  document.getElementById('radio-name')?.addEventListener('change', (ev) => {
    radioSetEdit({ kind: 'modelName', name: (ev.target as HTMLInputElement).value.trim() });
    render();
  });
  document.getElementById('radio-discard')?.addEventListener('click', () => {
    radioUi.edits = [];
    radioUi.preview = undefined;
    render();
  });
  document.getElementById('radio-review')?.addEventListener('click', run(async () => {
    radioUi.links ??= await window.omni.radioFcLinks();
    radioUi.preview = await window.omni.radioPreview(radioUi.file!, radioUi.edits, radioUi.links, radioUi.unlockSticks);
  }));
  document.getElementById('radio-write')?.addEventListener('click', run(async () => {
    const pv = radioUi.preview!;
    const stops = pv.problems.filter((p) => p.level === 'stop');
    const text = `Write these changes to "${radioUi.view?.name}" on the radio?\n\n${pv.lines.map((l) => `- ${l}`).join('\n')}${stops.length ? `\n\nWARNING:\n${stops.map((p) => `- ${p.text}`).join('\n')}` : ''}\n\nThe app backs up the model file first.`;
    if (!confirm(text)) return;
    radioUi.busy = true;
    const r = await window.omni.radioWrite(radioUi.file!, radioUi.edits, radioUi.text!, radioUi.unlockSticks);
    await radioRefreshModel();
    radioUi.backups = await window.omni.radioBackups();
    radioUi.msg = { kind: 'ok', html: `Written and read back. Backup: <b>${esc(r.backup)}</b>.<br>Now unplug the USB cable: the radio loads the change. Check the mixes on the radio screen, then with the quad connected (props off) check ARM and your switches in the Modes tab before flying.` };
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-rrest]').forEach((el) => el.addEventListener('click', run(async () => {
    const b = el.dataset.rrest!;
    if (!confirm(`Put back ${b} over "${radioUi.view?.name}" on the radio? The current file is backed up first.`)) return;
    const r = await window.omni.radioRestore(radioUi.file!, b);
    await radioRefreshModel();
    radioUi.backups = await window.omni.radioBackups();
    radioUi.msg = { kind: 'ok', html: `Put back. The file it replaced is saved as <b>${esc(r.before)}</b>. Unplug the USB so the radio loads it.` };
  })));
  document.getElementById('radio-open-bk')?.addEventListener('click', () => void window.omni.radioOpenBackups());
  document.getElementById('radio-elrs-web')?.addEventListener('click', () => void window.omni.radioOpenElrs());
  document.getElementById('radio-pad')?.addEventListener('click', () => {
    radioUi.pad = !radioUi.pad;
    if (radioUi.padRaf) cancelAnimationFrame(radioUi.padRaf);
    render();
    if (radioUi.pad) radioPadLoop();
  });
  if (!radioUi.loaded) {
    radioUi.loaded = true;
    void window.omni.radioState().then((st) => {
      radioUi.st = st;
      return window.omni.radioBackups();
    }).then((b) => {
      radioUi.backups = b;
      if (activeTab === 'radio') render();
    }).catch(() => undefined);
  }
  if (radioUi.pad) radioPadLoop();
}

// ---- Compatibility: "Works with" badge on the tab title + a section at the bottom of the tab ----
type CompatStatusR = 'tested' | 'built' | 'readonly' | 'guide' | 'notyet' | 'no';
interface CompatData { groups: Array<{ id: string; title: string; short: string; rows: Array<{ item: string; status: CompatStatusR; note?: string }> }>; labels: Record<CompatStatusR, string>; tabs: Record<string, string> }
let compatData: CompatData | undefined;
const COMPAT_ICON: Record<CompatStatusR, string> = { tested: '✔', built: '✓', readonly: '👁', guide: '📖', notyet: '…', no: '✕' };

function decorateCompat() {
  if (!compatData) {
    void window.omni.compat?.().then((d) => {
      compatData = d;
      decorateCompat();
    }).catch(() => undefined);
    return;
  }
  const g = compatData.groups.find((x) => x.id === compatData!.tabs[activeTab]);
  const content = $('content');
  if (!g || content.querySelector('#compat')) return;
  const h2 = content.querySelector('h2');
  if (h2 && !h2.querySelector('.compat-badge')) {
    h2.insertAdjacentHTML('beforeend', ` <a href="#" class="compat-badge">Works with<span class="compat-pop"><b>${esc(g.title)}</b><br>${esc(g.short)}<br><span class="muted">Click for the full list.</span></span></a>`);
  }
  const rows = g.rows.map((r) => `<tr><td class="cs-${r.status}">${COMPAT_ICON[r.status]} ${esc(compatData!.labels[r.status])}</td><td>${esc(r.item)}${r.note ? `<div class="muted small-text">${esc(r.note)}</div>` : ''}</td></tr>`).join('');
  content.insertAdjacentHTML('beforeend', `<details class="card compat" id="compat"><summary><b>Compatibility</b> <span class="muted small-text">what ${esc(g.title.toLowerCase())} hardware and firmware this tab works with</span></summary><table class="grid">${rows}</table></details>`);
  content.querySelector('.compat-badge')?.addEventListener('click', (e) => {
    e.preventDefault();
    const d = document.getElementById('compat') as HTMLDetailsElement | null;
    if (d) {
      d.open = true;
      d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}


// ---- Saved quads (Home): save the current quad under a name, practise on it, switch to it ----
const sq: { list: SavedQuadR[]; msg?: { kind: 'ok' | 'stop'; text: string }; busy?: boolean } = { list: [] };
const practiceValue = () => (state.practice?.quad ? `practice:${state.practice.quad}` : 'practice');

/** Adds "Practice (name)" to the Mode list for each saved quad. */
function setPracticeOptions(list: SavedQuadR[]) {
  sq.list = list;
  const sel = $<HTMLSelectElement>('mode');
  const keep = sel.value;
  sel.querySelectorAll('option[value^="practice:"]').forEach((o) => o.remove());
  const base = sel.querySelector('option[value="practice"]');
  let after = base;
  for (const q of list) {
    const o = document.createElement('option');
    o.value = `practice:${q.slug}`;
    o.textContent = `Practice (${q.name})`;
    after?.after(o);
    after = o;
  }
  sel.value = Array.from(sel.options).some((o) => o.value === keep) ? keep : state.practice ? practiceValue() : sel.value;
}

async function savedQuadsCard(): Promise<string> {
  const list = await window.omni.quadsList().catch(() => [] as SavedQuadR[]);
  setPracticeOptions(list);
  const connected = state.mode !== 'disconnected';
  const msg = sq.msg ? `<div class="${sq.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(sq.msg.text)}</div>` : '';
  const rows = list.map((q) => `<tr><td><b>${esc(q.name)}</b>${q.board ? ` <span class="muted small-text">${esc(q.board)}</span>` : ''}<div class="muted small-text">saved ${esc(q.savedAt ? when(q.savedAt) : '?')}${q.hasSnapshot ? '' : ' · settings not seen yet'}${q.hasWiring ? ' · wiring' : ''}</div></td>
    <td class="row"><button class="small" data-sqpractice="${esc(q.slug)}" ${q.hasSnapshot && !connected ? '' : 'disabled'} title="Practise on this quad's settings (no quad needed)">Practice</button>
    <button class="small" data-sqload="${esc(q.slug)}" ${connected ? 'disabled title="Disconnect first"' : ''}>Switch to</button>
    <button class="small" data-sqdel="${esc(q.slug)}">Delete</button></td></tr>`).join('');
  return `<div class="card" id="sq-card"><h3>Saved quads</h3>
    <p class="muted small-text">Save this quad under a name: its My quad rules, the settings the app last saw (for practice mode) and its Wiring pictures and labels. Saving again with the same name replaces it. Switching saves the current quad first, so nothing is lost.</p>
    <div class="row"><input id="sq-name" maxlength="40" value="${esc(myQuad?.name ?? 'My quad')}"> <button id="sq-save" class="primary" ${sq.busy ? 'disabled' : ''}>Save this quad</button></div>
    ${msg}
    ${list.length ? `<table class="list">${rows}</table>` : '<p class="muted small-text">No saved quads yet.</p>'}</div>`;
}

function wireSavedQuads() {
  if (!document.getElementById('sq-card')) return;
  const errText = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  document.getElementById('sq-save')?.addEventListener('click', async () => {
    const name = (document.getElementById('sq-name') as HTMLInputElement).value.trim();
    if (!name) return;
    if (sq.list.some((q) => q.name.toLowerCase() === name.toLowerCase()) && !confirm(`Replace the saved quad "${name}" with this one?`)) return;
    try {
      const r = await window.omni.quadsSave(name);
      setPracticeOptions(r.list);
      sq.msg = { kind: 'ok', text: `Saved as "${name}".` };
    } catch (e) {
      sq.msg = { kind: 'stop', text: errText(e) };
    }
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-sqload]').forEach((b) => b.addEventListener('click', async () => {
    const q = sq.list.find((x) => x.slug === b.dataset.sqload);
    if (!q || !confirm(`Switch to "${q.name}"?\n\nYour current quad (${myQuad?.name ?? 'My quad'}) is saved first under its own name. Then My quad, practice mode and Wiring show "${q.name}". Nothing is sent to any quad.`)) return;
    try {
      const r = await window.omni.quadsLoad(q.slug);
      myQuad = r.profile;
      mq.draft = undefined;
      wr.view = undefined;
      setPracticeOptions(r.list);
      sq.msg = { kind: 'ok', text: `Now on "${r.profile.name}". "${r.keptAs}" was saved first.` };
    } catch (e) {
      sq.msg = { kind: 'stop', text: errText(e) };
    }
    render();
  }));
  document.querySelectorAll<HTMLElement>('[data-sqpractice]').forEach((b) => b.addEventListener('click', () => {
    const sel = $<HTMLSelectElement>('mode');
    sel.value = `practice:${b.dataset.sqpractice}`;
    void onConnectClick();
  }));
  document.querySelectorAll<HTMLElement>('[data-sqdel]').forEach((b) => b.addEventListener('click', async () => {
    const q = sq.list.find((x) => x.slug === b.dataset.sqdel);
    if (!q || !confirm(`Delete the saved quad "${q.name}"? Its saved settings snapshot and wiring pictures go too. This can't be undone.`)) return;
    try {
      setPracticeOptions(await window.omni.quadsDelete(q.slug));
      sq.msg = { kind: 'ok', text: `Deleted "${q.name}".` };
    } catch (e) {
      sq.msg = { kind: 'stop', text: errText(e) };
    }
    render();
  }));
}

// ---- Wiring tab: pictures of the FC and ESC with pad labels, plus the pinout from the quad's settings ----
const BOARD_NAMES: Record<BoardR, string> = { fc: 'Flight controller', esc: 'ESC' };
const wr: {
  view?: WiringView;
  /** A pinout row waiting to be placed with the next click on the picture. */
  placing?: { board: BoardR; pad: string; note: string };
  /** Label being added (new spot) or edited (index). */
  edit?: { board: BoardR; index?: number; x: number; y: number; pad: string; note: string };
  url?: { board: BoardR; text: string };
  pasteFor?: BoardR;
  section?: 'conn' | 'fc' | 'wizard' | 'pics';
  live?: { checks: Record<string, { state: 'ok' | 'bad' | 'look'; text: string }>; at: string };
  liveBusy?: boolean;
  addKind?: string;
  step?: number;
  /** Show just the numbers on a crowded picture (names stay in the list). */
  numbersOnly?: Partial<Record<BoardR, boolean>>;
  msg?: { board: BoardR; kind: 'ok' | 'stop'; text: string };
  busy?: boolean;
} = {};

async function wiringTab(): Promise<string> {
  wr.view = await window.omni.wiringGet();
  const v = wr.view;
  const src = v.source
    ? `<p class="muted small-text">Pinout worked out from ${esc(v.source)}. It follows your Ports, Motors and Configuration settings; it can't see what is actually soldered.</p>`
    : '<div class="problem info">Connect your quad once (or use practice mode) and the pinout fills in from its settings. You can still load pictures and place labels now.</div>';
  return `<h2>Wiring</h2>
    <p class="muted">How everything on this quad connects: a connections diagram, the FC's pads, a step-by-step wiring wizard, and pictures of your FC and ESC with the pads labelled. Everything here is saved with this quad (Home &gt; Saved quads).</p>
    ${src}
    <div class="seg wire-seg">${WIRE_SECTIONS.map(([id, label]) => `<button class="${(wr.section ?? 'conn') === id ? 'on' : ''}" data-wsec="${id}">${label}</button>`).join('')}</div>
    ${(wr.section ?? 'conn') === 'conn' ? connectionsCard() || noPinout() : ''}
    ${wr.section === 'fc' ? fcDiagramCard() : ''}
    ${wr.section === 'wizard' ? wiringWizardCard() : ''}
    ${wr.section === 'pics' ? (['fc', 'esc'] as BoardR[]).map((b) => wiringBoardCard(b)).join('') : ''}`;
}

const WIRE_SECTIONS: Array<[string, string]> = [['conn', 'Connections'], ['fc', 'FC diagram'], ['wizard', 'Wiring wizard'], ['pics', 'Pictures & labels']];
const noPinout = () => '<div class="card"><p class="muted">Nothing to draw yet: the app needs to have seen this quad\'s settings once (connect it, or use practice mode).</p></div>';

/** The FC on its own: every pad group, what each pad is for, used or free. */
function fcDiagramCard(): string {
  const v = wr.view!;
  if (!v.fcDiagram) return noPinout();
  const free = v.fcGroups.flatMap((g) => g.pads.filter((p) => !p.used && /^(TX|RX)\d/.test(p.pad)).map((p) => p.pad));
  return `<div class="card"><h3>FC diagram</h3>
    <p class="muted small-text">Every pad group the flight controller's firmware knows about, what each pad does on this quad, and which are free. It's laid out by group, not where the pads sit on the board: use the maker's diagram (Pictures &amp; labels) for that. Hover a pad for details; the grey code is the processor pin.</p>
    <div class="wire-key"><span><span class="fd-key used"></span>In use</span><span><span class="fd-key free"></span>Free</span></div>
    <div class="wire-diagram">${v.fcDiagram}</div>
    ${free.length ? `<p class="small-text">Free UART pads: <b>${esc(free.join(', '))}</b>. A GPS or other serial part needs both TX and RX of one UART; a VTX control wire needs only a TX.</p>` : ''}</div>`;
}

// ---- Wiring wizard: one part at a time, each wire ticked, then power-on checks ----
interface WizStep { id: string; title: string; intro: string; items: Array<{ key: string; text: string; sub?: string; kind?: string; go?: string }>; pads: string[] }
function wizardSteps(): WizStep[] {
  const v = wr.view!;
  const steps: WizStep[] = [{ id: 'start', title: 'Your parts', intro: 'First tell the wizard what goes on this quad, then get everything ready. Take your time: a calm, clean solder job is the best way to a quad that works the first time.', pads: [], items: [
    { key: 'start:unplug', text: 'No battery plugged in, and USB unplugged.' },
    { key: 'start:tools', text: 'Soldering iron (about 350-400 °C for signal pads, hotter for the battery lead), flux, solder, tweezers, a multimeter.' },
    { key: 'start:plan', text: 'Look at the Connections and FC diagram views, and the maker\'s wiring diagram for your boards.' },
    { key: 'start:tin', text: 'Tin the pads and the wire ends first, then join them. Keep wires short and neat, away from props.' },
  ] }];
  const order = ['esc', 'rx', 'vtx', 'hd', 'cam', 'gps', 'led', 'buzzer'];
  const devs = [...v.devices].sort((a, b) => (order.indexOf(a.id) + 99) % 99 - (order.indexOf(b.id) + 99) % 99);
  for (const d of devs) {
    const items: WizStep['items'] = d.wires.map((w) => ({ key: `${d.id}:${w.from}>${w.to}`, text: `FC ${w.from}${w.pin ? ` (${w.pin})` : ''} → ${d.role} ${w.to}`, sub: w.note, kind: w.kind }));
    if (d.planned) {
      const i = Number(d.id.split('-')[1]);
      if (v.setup[i]?.length) items.push({ key: `${d.id}:setup`, text: 'Turn on its port and features', sub: `${v.setup[i].join(' · ')}. Use "Set up in CLI" on the Connections view, then save.` });
    }
    if (d.id === 'esc') {
      items.unshift({ key: 'esc:battery', text: 'Battery lead (XT60) to the ESC battery pads: red to +, black to -', sub: 'Solder the low-ESR capacitor across the same pads, short legs, right way round.', kind: 'battery' });
      for (let i = 1; i <= Math.max(4, v.fcGroups.find((g) => g.name === 'Motor outputs')?.pads.filter((p) => p.used).length ?? 4); i++) items.push({ key: `esc:motor${i}`, text: `Motor ${i}: its 3 wires to the ESC motor ${i} pads, any order`, sub: i === 1 ? 'Spin direction is fixed later in the ESC tab, so wire order doesn\'t matter. Check the ESC\'s motor numbering against the FC\'s.' : undefined, kind: 'motor' });
      items.push({ key: 'esc:plug', text: 'ESC plug to the FC (check the pin order matches on both ends first)', kind: 'signal' });
    }
    steps.push({ id: d.id, title: d.part ? `${d.role}: ${d.part}` : d.role, intro: d.tips.join(' '), items, pads: d.wires.map((w) => w.from) });
  }
  steps.push({ id: 'check', title: 'Check before power', intro: 'Do these in order before the first battery. Most dead boards die at this moment.', pads: [], items: [
    { key: 'check:bridges', text: 'Look at every joint closely (phone camera zoom works): no solder bridges between neighbouring pads, no loose strands.' },
    { key: 'check:short', text: 'Multimeter on beep: no short between battery + and - at the XT60.' },
    { key: 'check:smoke', text: 'First plug-in through a smoke stopper (or a fused lead). Props off.' },
    { key: 'check:connect', text: 'Battery in first, then USB. Connect in this app.', go: 'setup' },
    { key: 'check:rx', text: 'Receiver tab: sticks move the right channels.', go: 'receiver' },
    { key: 'check:video', text: 'Goggles show the camera with the OSD; Video Transmitter tab reaches the VTX.', go: 'vtx' },
    { key: 'check:motors', text: 'Motors tab, props off: motor order and direction wizard.', go: 'motors' },
    { key: 'check:save', text: 'Home: Save this quad, so the wiring is saved with it.', go: 'home' },
  ] });
  return steps;
}

function wiringWizardCard(): string {
  const v = wr.view!;
  if (!v.devices.length && !v.common.length) return noPinout();
  const steps = wizardSteps();
  const done = new Set(v.wiring.done ?? []);
  const i = Math.min(Math.max(0, wr.step ?? 0), steps.length - 1);
  const st = steps[i];
  const count = (x: WizStep) => x.items.filter((it) => done.has(it.key)).length;
  const pills = steps.map((x, n) => `<button class="wiz-pill ${n === i ? 'on' : ''} ${count(x) === x.items.length ? 'done' : ''}" data-wstep="${n}">${n + 1}. ${esc(x.title.split(':')[0])} <span>${count(x)}/${x.items.length}</span></button>`).join('');
  const img = v.images.fc;
  const labels = v.wiring.fc.labels.filter((l) => st.pads.some((p) => p === l.pad || p.split(' / ').includes(l.pad)));
  const pic = img && st.pads.length
    ? `<div class="wire-pic"><div class="wire-img static"><img src="${img}" alt="FC picture" draggable="false">${labels.map((l) => `<span class="wire-dot" style="left:${(l.x * 100).toFixed(2)}%;top:${(l.y * 100).toFixed(2)}%"><span>✓</span>${esc(l.pad)}</span>`).join('')}</div>
       <p class="muted small-text">${labels.length ? 'Pads for this step, from your labels.' : 'None of this step\'s pads are labelled on your FC picture yet (Pictures & labels).'}</p></div>`
    : st.pads.length ? '<p class="muted small-text">Tip: add your FC picture and label its pads (Pictures &amp; labels) and the pads for each step show here.</p>' : '';
  const items = st.items.map((it) => `<label class="wiz-item ${done.has(it.key) ? 'done' : ''}"><input type="checkbox" data-wdone="${esc(it.key)}" ${done.has(it.key) ? 'checked' : ''}>
      ${it.kind ? `<span class="wkey w-${esc(it.kind)}"></span>` : ''}<span><b>${esc(it.text)}</b>${it.sub ? `<div class="muted small-text">${esc(it.sub)}</div>` : ''}${it.go ? ` <a href="#" data-go="${it.go}" class="small-text">Open</a>` : ''}</span></label>`).join('');
  const all = steps.reduce((a, x) => a + x.items.length, 0);
  const allDone = steps.reduce((a, x) => a + count(x), 0);
  return `<div class="card" id="wr-wiz"><h3>Wiring wizard <span class="muted small-text">${allDone} of ${all} done</span></h3>
    <div class="wiz-pills">${pills}</div>
    <h4 class="wiz-title">Step ${i + 1} of ${steps.length}: ${esc(st.title)}</h4>
    ${st.intro ? `<p class="muted">${esc(st.intro)}</p>` : ''}
    ${st.id === 'start' ? commonPartCard(true) : ''}
    <div class="wire-grid"><div class="wiz-items">${items}</div>${pic ? `<div>${pic}</div>` : ''}</div>
    <p class="row"><button id="wiz-back" ${i === 0 ? 'disabled' : ''}>Back</button> <button id="wiz-next" class="primary" ${i === steps.length - 1 ? 'disabled' : ''}>Next</button>
      <span class="grow"></span><button class="small" id="wiz-reset" ${allDone ? '' : 'disabled'}>Clear all ticks</button></p>
    <p class="muted small-text">Ticks are saved with this quad. The wizard follows this quad's settings, so set up Ports first if you're adding a new part.</p></div>`;
}

/** Common parts you can add to the plan, and the ones already planned. */
function commonPartCard(inWizard = false): string {
  const v = wr.view!;
  const have = new Set(v.devices.filter((d) => !d.planned).map((d) => d.id));
  if (v.devices.find((d) => d.id === 'esc')?.wires.some((w) => w.to === 'TLM')) have.add('esctlm');
  const plannedKinds = new Set((v.wiring.planned ?? []).map((p) => p.kind));
  const options = v.common.filter((c) => !(c.existing && have.has(c.existing)) && !plannedKinds.has(c.kind));
  const pick = options.find((c) => c.kind === wr.addKind) ?? options[0];
  const takenUarts = new Set((v.wiring.planned ?? []).map((p) => p.uart).filter(Boolean));
  const freeU = pick ? pick.free.filter((n) => !takenUarts.has(n)) : [];
  const partSel = pick?.choices.length ? `<label class="stack">Which one<select id="wr-add-part">${pick.choices.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}${c.owned ? ' (on my quad)' : ''}</option>`).join('')}<option value="">Other / not listed</option></select></label>` : '';
  const uartSel = pick && pick.uart !== 'none'
    ? freeU.length ? `<label class="stack">UART<select id="wr-add-uart">${freeU.map((n) => `<option value="${n}">UART${n}</option>`).join('')}</select></label>` : '<div class="problem info">No free UART for this part. Free one on the Ports tab (or use soft serial).</div>'
    : '';
  const planned = (v.wiring.planned ?? []).map((p, i) => {
    const c = v.common.find((x) => x.kind === p.kind);
    const lines = v.setup[i] ?? [];
    const name = p.partId ? c?.choices.find((x) => x.id === p.partId)?.name : undefined;
    return `<tr><td><b>${esc(c?.label ?? p.kind)}</b>${name ? `: ${esc(name)}` : ''}${p.uart ? ` on UART${p.uart}` : ''}</td>
      <td style="text-align:right">${lines.length ? `<button class="small" data-wrsetup="${i}" title="${esc(lines.join('\n'))}">Set up in CLI</button>` : '<span class="muted small-text">No settings needed</span>'}
      <button class="small" data-wrunplan="${i}">Remove</button></td></tr>`;
  }).join('');
  return `<div class="card" id="wr-add"><h3>${inWizard ? 'Your parts' : 'Add a common part'}</h3>
    ${inWizard ? `<p class="small-text">Already on this quad (from its settings): ${v.devices.filter((d) => !d.planned).map((d) => `<b>${esc(d.role)}</b>${d.part ? ` (${esc(d.part)})` : ''}`).join(', ') || 'nothing yet'}. Part names come from Build &amp; Parts ("on my quad").</p>
      <p class="small-text">Which other accessories go on this quad? Add each one, and pick the exact part from the library when it's listed (your own parts too). Each gets its own step.</p>` : ''}
    <p class="muted small-text">Plan a part this quad doesn't have set up yet. It shows dashed in the diagram and gets its own step in the wiring wizard, with the free pads to use. "Set up in CLI" puts the lines that turn on its port in the CLI box; you send them and save.</p>
    ${options.length ? `<div class="row add-part-row"><label class="stack">Part<select id="wr-add-kind">${options.map((c) => `<option value="${c.kind}" ${c === pick ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
      ${partSel}${uartSel}<button id="wr-add-go" class="primary" ${pick && pick.uart !== 'none' && !freeU.length ? 'disabled' : ''}>Add to plan</button></div>
      ${pick ? `<p class="muted small-text">${esc(pick.blurb)}${pick.uart === 'tx' ? ' Needs only a free TX pad.' : pick.uart === 'rx' ? ' Needs only a free RX pad.' : pick.uart === 'both' ? ' Needs a UART with both TX and RX free.' : ''}</p>` : ''}` : '<p class="muted small-text">Every common part is already on this quad or planned.</p>'}
    ${planned ? `<table class="list">${planned}</table>` : ''}</div>`;
}

const WIRE_KEY: Array<[string, string]> = [['signal', 'Signal'], ['power', 'Power +'], ['ground', 'Ground'], ['video', 'Video'], ['battery', 'Battery'], ['motor', 'Motor phases']];
/** Block diagram: the FC wired to the ESC, camera, VTX, receiver and the rest, plus a wire list per part. */
function connectionsCard(): string {
  const v = wr.view!;
  if (!v.diagram) return '';
  const tips = v.devices.flatMap((d) => d.tips.map((t) => `<li><b>${esc(d.role)}:</b> ${esc(t)}</li>`)).join('');
  const live = wr.live?.checks ?? {};
  const badge = (id: string) => live[id] ? `<span class="live-badge ${live[id].state}">${live[id].state === 'ok' ? '✓ working' : live[id].state === 'bad' ? '✗ problem' : '? look'}</span>` : '';
  const lists = v.devices.map((d) => `<details class="wire-dev ${d.planned ? 'planned' : ''}" ${live[d.id] && live[d.id].state !== 'ok' ? 'open' : ''}><summary><b>${d.planned ? 'Planned: ' : ''}${esc(d.role)}</b>${d.part ? ` <span class="muted small-text">${esc(d.part)}</span>` : ''} <span class="muted small-text">${d.wires.length} wire${d.wires.length === 1 ? '' : 's'}</span> ${badge(d.id)}</summary>
      ${live[d.id] ? `<div class="small-text live-text ${live[d.id].state}">${esc(live[d.id].text)}</div>` : ''}
      <table class="list">${d.wires.map((w) => `<tr><td><span class="wkey w-${esc(w.kind)}"></span>FC ${esc(w.from)}${w.pin ? ` <span class="muted small-text">${esc(w.pin)}</span>` : ''}</td><td>→ ${esc(d.role)} ${esc(w.to)}${w.note ? `<div class="muted small-text">${esc(w.note)}</div>` : ''}</td></tr>`).join('')}</table></details>`).join('');
  const liveRow = `<div class="row live-row"><button id="wr-live" ${state.mode === 'betaflight' && !wr.liveBusy ? '' : 'disabled'}>${wr.liveBusy ? 'Checking…' : 'Check live'}</button>
    <span class="muted small-text">${state.mode === 'betaflight' ? (wr.live ? `Checked ${esc(when(wr.live.at))}. ` : '') + 'Reads what the connected quad actually sees: receiver signal, VTX, GPS, motors, battery voltage. Nothing is changed. Battery in, props off; radio on for the receiver check.' : 'Connect the quad to check which parts actually answer.'}</span></div>`;
  return `<div class="card" id="wr-conn"><h3>Connections</h3>
    <p class="muted small-text">What connects to what, from this quad's settings. Part names come from the parts ticked "on my quad" in Build &amp; Parts. Hover a wire for details. 5V, 9V and GND appear once per part; boards have several of those pads.</p>
    ${liveRow}
    <div class="wire-key">${WIRE_KEY.map(([k, l]) => `<span><span class="wkey w-${k}"></span>${l}</span>`).join('')}<span><span class="wkey planned-key"></span>Planned</span></div>
    <div class="wire-diagram">${v.diagram}</div>
    ${tips ? `<ul class="small-text wire-tips">${tips}</ul>` : ''}
    <div class="wire-devs">${lists}</div></div>
    ${commonPartCard()}`;
}

function wiringBoardCard(board: BoardR): string {
  const v = wr.view!;
  const b = v.wiring[board];
  const img = v.images[board];
  const rows = v.pinout.filter((r) => r.board === board);
  const placedNo = (pad: string) => b.labels.map((l, i) => (l.pad === pad ? i + 1 : 0)).filter(Boolean);
  const msg = wr.msg?.board === board ? `<div class="${wr.msg.kind === 'ok' ? 'ok' : 'problem stop'}">${esc(wr.msg.text)}</div>` : '';
  const placing = wr.placing?.board === board ? `<div class="problem info">Click the <b>${esc(wr.placing.pad)}</b> pad on the picture. <button class="small" id="wr-place-cancel">Cancel</button></div>` : '';
  const pic = img
    ? `<div class="wire-img ${wr.placing?.board === board ? 'placing' : ''} ${wr.numbersOnly?.[board] ? 'nums' : ''}" data-wboard="${board}"><img src="${img}" alt="${BOARD_NAMES[board]} picture" draggable="false">
        ${b.labels.map((l, i) => `<button class="wire-dot" style="left:${(l.x * 100).toFixed(2)}%;top:${(l.y * 100).toFixed(2)}%" data-wlabel="${board}:${i}" title="${esc(l.note)}"><span>${i + 1}</span>${esc(l.pad)}</button>`).join('')}</div>
       <p class="muted small-text">Click the picture to label a pad, or use Place next to a pinout line. Click a label to change or remove it.</p>`
    : `<div class="wire-empty">No picture yet. Use the maker's wiring diagram, a product photo, or your own photo.</div>`;
  const ed = wr.edit?.board === board ? wr.edit : undefined;
  const editor = ed ? `<div class="card wire-edit"><h3>${ed.index === undefined ? 'New label' : `Label ${ed.index + 1}`}</h3>
      <div class="row"><label class="stack">Pad<input id="wr-pad" list="wr-pads-${board}" value="${esc(ed.pad)}" maxlength="24" placeholder="e.g. UART2 TX"></label>
      <label class="stack grow">Goes to<input id="wr-note" value="${esc(ed.note)}" maxlength="80" placeholder="e.g. Receiver RX"></label></div>
      <datalist id="wr-pads-${board}">${v.pads[board].map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
      <p><button class="primary small" id="wr-ok">Save label</button> ${ed.index !== undefined ? '<button class="small" id="wr-del">Remove</button>' : ''} <button class="small" id="wr-cancel">Cancel</button></p></div>` : '';
  const urlBox = wr.url?.board === board ? `<div class="row"><input id="wr-url" class="grow" placeholder="https://… picture address (right-click the picture > Copy image address)" value="${esc(wr.url.text)}"> <button class="small primary" id="wr-url-go" ${wr.busy ? 'disabled' : ''}>${wr.busy ? 'Downloading…' : 'Get picture'}</button> <button class="small" id="wr-url-cancel">Cancel</button></div>` : '';
  const pasteHint = wr.pasteFor === board ? '<div class="problem info">Press Ctrl+V now to paste the picture you copied.</div>' : '';
  const list = rows.length
    ? `<table class="list wire-list">${rows.map((r) => {
        const n = placedNo(r.pad);
        return `<tr><td><b>${esc(r.pad)}</b>${r.pin ? ` <span class="muted small-text">${esc(r.pin)}</span>` : ''}</td><td>${esc(r.to)}${r.tip ? `<div class="muted small-text">${esc(r.tip)}</div>` : ''}</td>
          <td>${n.length ? `<span class="good-text">on picture (${n.join(', ')})</span>` : img ? `<button class="small" data-wplace="${board}" data-pad="${esc(r.pad)}" data-note="${esc(r.to)}">Place</button>` : ''}</td></tr>`;
      }).join('')}</table>`
    : '<p class="muted small-text">No pinout yet.</p>';
  const own = b.labels.filter((l) => !rows.some((r) => r.pad === l.pad));
  const ownList = own.length ? `<p class="muted small-text">Your other labels: ${own.map((l) => `${b.labels.indexOf(l) + 1}. ${esc(l.pad)}${l.note ? ` (${esc(l.note)})` : ''}`).join(' · ')}</p>` : '';
  return `<div class="card" id="wr-${board}"><h3>${BOARD_NAMES[board]}</h3>
    <div class="row wire-btns"><label class="button small">From a file<input type="file" accept="image/png,image/jpeg,image/webp" data-wfile="${board}" hidden></label>
      <button class="small" data-wurl="${board}">From a link</button>
      <button class="small" data-wpaste="${board}">Paste</button>
      ${img ? `<button class="small" data-wclearimg="${board}">Remove picture</button>` : ''}
      ${b.labels.length ? `<button class="small" data-wclearlabels="${board}">Clear labels</button> <label class="small-text"><input type="checkbox" data-wnums="${board}" ${wr.numbersOnly?.[board] ? 'checked' : ''}> Numbers only</label>` : ''}</div>
    ${urlBox}${pasteHint}${msg}${placing}
    <div class="wire-grid"><div class="wire-pic">${pic}${editor}</div><div>${list}${ownList}</div></div></div>`;
}

async function saveWiring() {
  if (!wr.view) return;
  wr.view.wiring = await window.omni.wiringSave(wr.view.wiring);
}

async function setWiringPicture(board: BoardR, how: () => Promise<unknown>) {
  wr.busy = true;
  wr.msg = undefined;
  render();
  try {
    await how();
    wr.url = undefined;
    wr.pasteFor = undefined;
    wr.msg = { board, kind: 'ok', text: 'Picture saved. Now click the pads to label them.' };
  } catch (e) {
    wr.msg = { board, kind: 'stop', text: String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') };
  }
  wr.busy = false;
  render();
}

const readAsDataUrl = (f: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => bad(new Error('Could not read that picture.'));
  r.readAsDataURL(f);
});

/** Ctrl+V on the Wiring tab: an image on the clipboard goes to the board that asked for it (FC if none). */
function onWiringPaste(e: ClipboardEvent) {
  if (activeTab !== 'wiring') return;
  if ((e.target as HTMLElement | null)?.closest?.('input,textarea')) return;
  const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === 'file' && /^image\/(png|jpeg|webp)$/.test(i.type));
  const f = item?.getAsFile();
  if (!f) return;
  e.preventDefault();
  const board = wr.pasteFor ?? 'fc';
  void setWiringPicture(board, async () => window.omni.wiringImage(board, await readAsDataUrl(f)));
}

function wireWiring() {
  if (activeTab !== 'wiring' || !wr.view) return;
  const v = wr.view;
  document.querySelectorAll<HTMLInputElement>('[data-wfile]').forEach((inp) => inp.addEventListener('change', () => {
    const f = inp.files?.[0];
    const board = inp.dataset.wfile as BoardR;
    if (f) void setWiringPicture(board, async () => window.omni.wiringImage(board, await readAsDataUrl(f)));
  }));
  document.querySelectorAll<HTMLElement>('[data-wurl]').forEach((b) => b.addEventListener('click', () => { wr.url = { board: b.dataset.wurl as BoardR, text: '' }; wr.pasteFor = undefined; render(); }));
  document.getElementById('wr-url-cancel')?.addEventListener('click', () => { wr.url = undefined; render(); });
  const urlInp = document.getElementById('wr-url') as HTMLInputElement | null;
  urlInp?.addEventListener('input', () => { if (wr.url) wr.url.text = urlInp.value; });
  urlInp?.focus();
  const goUrl = () => {
    const u = wr.url;
    if (!u || !urlInp?.value.trim()) return;
    void setWiringPicture(u.board, () => window.omni.wiringImageFromUrl(u.board, urlInp.value.trim()));
  };
  document.getElementById('wr-url-go')?.addEventListener('click', goUrl);
  urlInp?.addEventListener('keydown', (e) => e.key === 'Enter' && goUrl());
  document.querySelectorAll<HTMLElement>('[data-wpaste]').forEach((b) => b.addEventListener('click', async () => {
    const board = b.dataset.wpaste as BoardR;
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => /^image\/(png|jpeg|webp)$/.test(t));
        if (type) return void setWiringPicture(board, async () => window.omni.wiringImage(board, await readAsDataUrl(await it.getType(type))));
      }
      wr.msg = { board, kind: 'stop', text: 'There is no picture on the clipboard. In your browser, right-click the picture and pick "Copy image", then press Paste again.' };
    } catch {
      wr.pasteFor = board; // clipboard read not allowed: fall back to Ctrl+V
    }
    render();
  }));
  document.querySelectorAll<HTMLElement>('[data-wclearimg]').forEach((b) => b.addEventListener('click', () => {
    const board = b.dataset.wclearimg as BoardR;
    if (confirm(`Remove the ${BOARD_NAMES[board]} picture? The labels stay, so a new picture of the same board lines up.`)) void setWiringPicture(board, () => window.omni.wiringImage(board, null));
  }));
  document.querySelectorAll<HTMLElement>('[data-wclearlabels]').forEach((b) => b.addEventListener('click', async () => {
    const board = b.dataset.wclearlabels as BoardR;
    if (!confirm(`Remove all ${v.wiring[board].labels.length} labels from the ${BOARD_NAMES[board]} picture?`)) return;
    v.wiring[board].labels = [];
    wr.edit = undefined;
    await saveWiring();
    render();
  }));
  // Live check results on the diagram.
  for (const [id, c] of Object.entries(wr.live?.checks ?? {})) document.querySelector(`.wiring-diagram [data-dev="${CSS.escape(id)}"]`)?.classList.add(`live-${c.state}`);
  document.getElementById('wr-live')?.addEventListener('click', async () => {
    wr.liveBusy = true;
    render();
    try {
      wr.live = await window.omni.wiringLiveCheck();
    } catch (e) {
      alert(String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    }
    wr.liveBusy = false;
    render();
  });
  document.getElementById('wr-add-kind')?.addEventListener('change', (e) => { wr.addKind = (e.target as HTMLSelectElement).value; render(); });
  document.getElementById('wr-add-go')?.addEventListener('click', async () => {
    const kind = (document.getElementById('wr-add-kind') as HTMLSelectElement).value;
    const u = (document.getElementById('wr-add-uart') as HTMLSelectElement | null)?.value;
    const partId = (document.getElementById('wr-add-part') as HTMLSelectElement | null)?.value;
    v.wiring.planned = [...(v.wiring.planned ?? []), { kind, ...(partId ? { partId } : {}), ...(u ? { uart: Number(u) } : {}) }];
    await saveWiring();
    wr.addKind = undefined;
    render();
  });
  document.querySelectorAll<HTMLElement>('[data-wrunplan]').forEach((b) => b.addEventListener('click', async () => {
    v.wiring.planned = (v.wiring.planned ?? []).filter((_, i) => i !== Number(b.dataset.wrunplan));
    await saveWiring();
    render();
  }));
  document.querySelectorAll<HTMLElement>('[data-wrsetup]').forEach((b) => b.addEventListener('click', () => {
    const lines = v.setup[Number(b.dataset.wrsetup)] ?? [];
    if (!lines.length) return;
    cliPending = [...lines];
    cliPendingFrom = 'the Wiring tab';
    activeTab = 'cli';
    render();
  }));
  document.querySelectorAll<HTMLElement>('[data-wsec]').forEach((b) => b.addEventListener('click', () => { wr.section = b.dataset.wsec as typeof wr.section; wr.edit = undefined; wr.placing = undefined; render(); }));
  document.querySelectorAll<HTMLElement>('[data-wstep]').forEach((b) => b.addEventListener('click', () => { wr.step = Number(b.dataset.wstep); render(); }));
  document.getElementById('wiz-back')?.addEventListener('click', () => { wr.step = Math.max(0, (wr.step ?? 0) - 1); render(); });
  document.getElementById('wiz-next')?.addEventListener('click', () => { wr.step = (wr.step ?? 0) + 1; render(); });
  document.querySelectorAll<HTMLInputElement>('[data-wdone]').forEach((c) => c.addEventListener('change', async () => {
    const set = new Set(v.wiring.done ?? []);
    if (c.checked) set.add(c.dataset.wdone!);
    else set.delete(c.dataset.wdone!);
    v.wiring.done = [...set];
    await saveWiring();
    render();
  }));
  document.getElementById('wiz-reset')?.addEventListener('click', async () => {
    if (!confirm('Clear every tick in the wiring wizard?')) return;
    v.wiring.done = [];
    await saveWiring();
    render();
  });
  document.querySelectorAll<HTMLInputElement>('[data-wnums]').forEach((c) => c.addEventListener('change', () => {
    wr.numbersOnly = { ...(wr.numbersOnly ?? {}), [c.dataset.wnums as BoardR]: c.checked };
    render();
  }));
  document.querySelectorAll<HTMLElement>('[data-wplace]').forEach((b) => b.addEventListener('click', () => {
    wr.placing = { board: b.dataset.wplace as BoardR, pad: b.dataset.pad ?? '', note: b.dataset.note ?? '' };
    wr.edit = undefined;
    render();
  }));
  document.getElementById('wr-place-cancel')?.addEventListener('click', () => { wr.placing = undefined; render(); });
  document.querySelectorAll<HTMLElement>('.wire-img').forEach((box) => box.addEventListener('click', async (e) => {
    const board = box.dataset.wboard as BoardR;
    const dot = (e.target as HTMLElement).closest('[data-wlabel]') as HTMLElement | null;
    if (dot) {
      const i = Number(dot.dataset.wlabel!.split(':')[1]);
      const l = v.wiring[board].labels[i];
      wr.edit = { board, index: i, x: l.x, y: l.y, pad: l.pad, note: l.note };
      wr.placing = undefined;
      return render();
    }
    const r = (box.querySelector('img') as HTMLImageElement).getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    if (wr.placing?.board === board) {
      v.wiring[board].labels.push({ x, y, pad: wr.placing.pad, note: wr.placing.note });
      wr.placing = undefined;
      await saveWiring();
      return render();
    }
    wr.edit = { board, x, y, pad: '', note: '' };
    render();
  }));
  const padInp = document.getElementById('wr-pad') as HTMLInputElement | null;
  const noteInp = document.getElementById('wr-note') as HTMLInputElement | null;
  padInp?.addEventListener('change', () => {
    const row = v.pinout.find((r) => r.board === wr.edit?.board && r.pad === padInp.value);
    if (row && noteInp && !noteInp.value) noteInp.value = row.to;
  });
  if (wr.edit && wr.edit.index === undefined) padInp?.focus();
  document.getElementById('wr-cancel')?.addEventListener('click', () => { wr.edit = undefined; render(); });
  document.getElementById('wr-ok')?.addEventListener('click', async () => {
    const ed = wr.edit;
    if (!ed || !padInp?.value.trim()) return;
    const l = { x: ed.x, y: ed.y, pad: padInp.value.trim(), note: noteInp?.value.trim() ?? '' };
    if (ed.index === undefined) v.wiring[ed.board].labels.push(l);
    else v.wiring[ed.board].labels[ed.index] = l;
    wr.edit = undefined;
    await saveWiring();
    render();
  });
  document.getElementById('wr-del')?.addEventListener('click', async () => {
    const ed = wr.edit;
    if (!ed || ed.index === undefined) return;
    v.wiring[ed.board].labels.splice(ed.index, 1);
    wr.edit = undefined;
    await saveWiring();
    render();
  });
}

// ---------------- ExpressLRS: binding phrase, receiver over WiFi, firmware update ----------------
interface ElrsDeviceR { target: string; version: string; productName?: string; luaName?: string; regDomain?: string; moduleType?: string; radioType?: string; uid?: number[]; wifiOnInterval?: number; uartBaud?: number }
interface ElrsFileR { name: string; size: number; gz: boolean; target?: string }
interface ElrsProbeR { device: ElrsDeviceR; latest: { version?: string; url?: string; error?: string }; behind?: boolean; fileCheck?: { ok: boolean; problems: string[]; notes: string[] } }
const elrsUi: { phrase: string; show: boolean; uid?: number[]; host: string; probe?: ElrsProbeR; probing?: boolean; err?: string; file?: ElrsFileR; flashing?: boolean; result?: { status: string; message: string } } = { phrase: '', show: false, host: '10.0.0.1' };

function elrsTab(): string {
  const p = elrsUi.probe;
  const d = p?.device;
  const uidTxt = (u?: number[]) => (u ? u.join(', ') : '-');
  const match = elrsUi.uid && d?.uid ? (elrsUi.uid.every((x, i) => x === d.uid![i]) ? '<span class="ok-inline">✅ Matches the receiver</span>' : '<span class="deny">❌ Does not match the receiver: it will not bind with this phrase</span>') : '';
  const domainHint = d?.regDomain ? (/2G4/i.test(d.regDomain) ? '2.4 GHz (same everywhere)' : /FCC|915/i.test(d.regDomain) ? '900 MHz, FCC (USA and others)' : /EU|868/i.test(d.regDomain) ? '900 MHz, EU' : '') : '';
  const fc = p?.fileCheck;
  const f = elrsUi.file;
  return `<h2>ExpressLRS</h2>
    <p class="muted">Check your binding phrase, see what your receiver is running, and update it over WiFi. Works with ExpressLRS 3.x receivers and TX modules that have WiFi.</p>
    <div class="card"><h3>1. Binding phrase check</h3>
      <p class="muted small-text">Your radio's ExpressLRS module and the receiver must use the same binding phrase (and the same major version, like 3.x with 3.x). Type the phrase you used; the app works out the same 6-number UID that ExpressLRS makes from it. Nothing is sent anywhere.</p>
      <div class="row"><input id="elrs-phrase" type="${elrsUi.show ? 'text' : 'password'}" placeholder="binding phrase" value="${esc(elrsUi.phrase)}" style="width:240px" autocomplete="off">
        <label class="chk"><input type="checkbox" id="elrs-show" ${elrsUi.show ? 'checked' : ''}> Show</label>
        <span class="small-text">UID: <b>${uidTxt(elrsUi.uid)}</b></span> ${match}</div>
      ${d && !d.uid ? '<p class="muted small-text">The receiver did not report its UID (older firmware), so the app cannot compare.</p>' : ''}
      ${d?.uid && d.uid.every((x, i) => i < 2 || x === 0) ? '<p class="muted small-text">The receiver has no binding phrase set (it was bound with the bind button, or not bound yet).</p>' : ''}</div>
    <div class="card"><h3>2. Your receiver over WiFi</h3>
      <ol class="small-text">
        <li>Props off. Power the quad with the radio <b>off</b> (or out of range). After about a minute the receiver starts its own WiFi (the LED blinks fast). With the radio on, you can also pick <b>Enable WiFi</b> for the receiver in the ExpressLRS script on the radio.</li>
        <li>On this PC, join the WiFi network <b>ExpressLRS RX</b> (password <code>expresslrs</code>). Your internet stops while you're on it.</li>
        <li>Press <b>Check receiver</b>.</li></ol>
      <div class="row"><label>Address <input id="elrs-host" value="${esc(elrsUi.host)}" style="width:150px"></label>
        <button id="elrs-probe" class="primary" ${elrsUi.probing ? 'disabled' : ''}>${elrsUi.probing ? 'Checking…' : 'Check receiver'}</button>
        <button id="elrs-web" class="small">Open its web page</button></div>
      ${elrsUi.err ? `<div class="problem stop">${esc(elrsUi.err)}</div>` : ''}
      ${d ? `<table class="kv small-text">
        <tr><td>Device</td><td><b>${esc(d.productName ?? d.luaName ?? d.target)}</b> ${d.moduleType ? `(${esc(d.moduleType)})` : ''}</td></tr>
        <tr><td>Hardware target</td><td>${esc(d.target)}${d.radioType ? ` · ${esc(d.radioType)}` : ''}</td></tr>
        <tr><td>Firmware</td><td>${esc(d.version)} ${p!.latest.version ? (p!.behind ? `<span class="deny">newer version available: ${esc(p!.latest.version)}</span>` : `<span class="ok-inline">up to date (newest ${esc(p!.latest.version)})</span>`) : `<span class="muted">${esc(p!.latest.error ?? '')}</span>`}</td></tr>
        <tr><td>Regulatory domain</td><td>${esc(d.regDomain ?? '-')} ${domainHint ? `<span class="muted">${esc(domainHint)}</span>` : ''}</td></tr>
        <tr><td>Binding UID</td><td>${uidTxt(d.uid)}</td></tr>
        ${d.wifiOnInterval !== undefined ? `<tr><td>Starts WiFi after</td><td>${d.wifiOnInterval} s without a radio link</td></tr>` : ''}
        ${d.uartBaud ? `<tr><td>Serial speed to the FC</td><td>${d.uartBaud} baud</td></tr>` : ''}</table>
        <p class="muted small-text">Update the radio's module and the receiver to the same major version. The receiver and module domain must match too (900 MHz only; 2.4 GHz is the same everywhere).</p>` : ''}</div>
    <div class="card"><h3>3. Update the receiver firmware</h3>
      <p class="muted small-text">Make the firmware file with the free <b>ExpressLRS Configurator</b>: pick your receiver, the version, your binding phrase and domain, then use <b>Build</b> with the "WiFi update" or "Local download" method. It saves a <code>.bin.gz</code> (ESP8285 receivers) or <code>.bin</code> (ESP32). The app checks the file is built for the receiver you checked above before sending it, and never forces a mismatched file.</p>
      <div class="row"><button id="elrs-file">${f ? 'Pick another file…' : 'Pick firmware file…'}</button>
        ${f ? `<span class="small-text"><b>${esc(f.name)}</b> · ${kb(f.size)} · ${f.target ? `built for ${esc(f.target)}` : '<span class="deny">no ExpressLRS target inside</span>'}</span> <button id="elrs-file-clear" class="small">Remove</button>` : ''}</div>
      ${f && !d ? '<p class="muted small-text">Now check the receiver (step 2) so the app can compare.</p>' : ''}
      ${fc ? `${fc.problems.map((x) => `<div class="problem stop">${esc(x)}</div>`).join('')}${fc.ok ? '<div class="ok">The file matches this receiver.</div>' : ''}<ul class="small-text muted">${fc.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <div class="row"><button id="elrs-flash" class="primary" ${fc?.ok && !elrsUi.flashing ? '' : 'disabled'}>${elrsUi.flashing ? 'Updating… keep it powered' : 'Update receiver'}</button></div>
      ${elrsUi.result ? `<div class="${elrsUi.result.status === 'ok' ? 'ok' : 'problem stop'}">${esc(elrsUi.result.message)}</div>` : ''}
      <p class="muted small-text">Updating through the flight controller over USB (no WiFi) is planned for later.</p></div>`;
}

function wireElrs() {
  if (activeTab !== 'elrs') return;
  const ph = document.getElementById('elrs-phrase') as HTMLInputElement | null;
  ph?.addEventListener('input', async () => {
    elrsUi.phrase = ph.value;
    elrsUi.uid = ph.value ? await window.omni.elrsUid(ph.value) : undefined;
    const pos = ph.selectionStart;
    render();
    const again = document.getElementById('elrs-phrase') as HTMLInputElement | null;
    again?.focus();
    if (again && pos !== null) again.setSelectionRange(pos, pos);
  });
  document.getElementById('elrs-show')?.addEventListener('change', (e) => { elrsUi.show = (e.target as HTMLInputElement).checked; render(); });
  document.getElementById('elrs-host')?.addEventListener('change', (e) => { elrsUi.host = (e.target as HTMLInputElement).value.trim() || '10.0.0.1'; });
  document.getElementById('elrs-web')?.addEventListener('click', () => window.omni.radioOpenElrs());
  document.getElementById('elrs-probe')?.addEventListener('click', async () => {
    elrsUi.probing = true;
    elrsUi.err = undefined;
    render();
    try {
      elrsUi.probe = await window.omni.elrsProbe(elrsUi.host);
    } catch (err) {
      elrsUi.probe = undefined;
      elrsUi.err = String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
    elrsUi.probing = false;
    if (activeTab === 'elrs') render();
  });
  const recheck = async () => {
    if (!elrsUi.probe) return;
    try { elrsUi.probe = await window.omni.elrsProbe(elrsUi.host); } catch { /* keep the old answer */ }
  };
  document.getElementById('elrs-file')?.addEventListener('click', async () => {
    try {
      elrsUi.file = await window.omni.elrsPickFile();
      elrsUi.result = undefined;
      await recheck();
    } catch (err) {
      elrsUi.err = String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
    render();
  });
  document.getElementById('elrs-file-clear')?.addEventListener('click', async () => {
    await window.omni.elrsClearFile();
    elrsUi.file = undefined;
    if (elrsUi.probe) elrsUi.probe.fileCheck = undefined;
    render();
  });
  document.getElementById('elrs-flash')?.addEventListener('click', async () => {
    const d = elrsUi.probe?.device;
    if (!d || !elrsUi.file) return;
    if (!confirm(`Update ${d.productName ?? d.target} from ${d.version} with ${elrsUi.file.name}?\n\nProps off. Keep the quad powered until the receiver LED blinks normally again (about a minute). Don't close the app or leave the WiFi while it's sending.`)) return;
    elrsUi.flashing = true;
    elrsUi.result = undefined;
    render();
    try {
      const r = await window.omni.elrsFlash(elrsUi.host);
      elrsUi.result = { status: r.status, message: r.status === 'ok' ? `Done: ${r.message} Then bind check: power the radio and look for a solid receiver LED.` : r.message };
      if (r.status === 'ok') { elrsUi.file = undefined; elrsUi.probe = undefined; }
    } catch (err) {
      elrsUi.result = { status: 'error', message: String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') };
    }
    elrsUi.flashing = false;
    if (activeTab === 'elrs') render();
  });
}
