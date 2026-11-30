import { describe, it, expect } from 'vitest';
import { ConnectionManager } from '../src/core/connection';
import { PROFILE_SETTINGS } from '../src/core/settings';
import { FakeFc, FakeFcOptions } from './fake-fc';

function setup(opts: FakeFcOptions = {}) {
  const fc = new FakeFc(opts);
  const backups: Record<string, string> = {};
  const mgr = new ConnectionManager({
    listPorts: async () => fc.listPorts(),
    openPort: async () => fc.transport(),
    sleep: async () => {
      fc.tick();
    },
    now: () => new Date(2026, 10, 29, 15, 42),
    saveBackup: async (name, text) => {
      backups[name] = text;
      return `C:/backups/${name}`;
    },
    profileSettings: PROFILE_SETTINGS,
    rebootTimeoutMs: 2000,
  });
  return { fc, mgr, backups };
}

describe('connect in Betaflight mode', () => {
  it('finds the port, checks identity and saves a backup', async () => {
    const { mgr, backups } = setup();
    const r = await mgr.connect('betaflight');
    expect(r.ok).toBe(true);
    if (!r.ok || r.mode !== 'betaflight') throw new Error();
    expect(r.identity.summary).toContain('6S battery at 24.84 V');
    expect(r.backupPath).toBe('C:/backups/diff_2026-11-29_1542.txt');
    expect(backups['diff_2026-11-29_1542.txt']).toContain('set motor_output_limit = 92');
  });

  it('stops on the 1S gotcha and saves nothing', async () => {
    const { mgr, backups } = setup({ cells: 1 });
    const r = await mgr.connect('betaflight');
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error();
    expect(r.reason).toBe('stopped');
    expect(Object.keys(backups)).toEqual([]);
  });

  it('reports a busy port in plain words', async () => {
    const { mgr } = setup();
    (mgr as any).deps.openPort = async () => {
      throw new Error('Opening COM3: Access denied');
    };
    const r = await mgr.connect('betaflight');
    expect(!r.ok && r.reason).toBe('busy');
  });

  it('refuses protected settings and unconfirmed saves', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    expect((await mgr.runCommand('set motor_output_limit = 100')).policy.verdict).toBe('deny');
    expect((await mgr.runCommand('save')).policy.verdict).toBe('confirm');
    expect(fc.received).not.toContain('set motor_output_limit = 100');
    expect(fc.received).not.toContain('save');
  });

  it('tracks unsaved changes', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    await mgr.runCommand('set p_roll = 48');
    expect(mgr.unsaved).toBe(true);
  });
});

describe('ESC mode and switching', () => {
  it('connects in ESC mode and reports the ESC count', async () => {
    const { mgr } = setup();
    const r = await mgr.connect('esc');
    expect(r).toMatchObject({ ok: true, mode: 'esc', escCount: 4 });
  });

  it('needs the battery for ESC mode', async () => {
    const { mgr } = setup({ voltageCenti: 480, cells: 0 });
    const r = await mgr.connect('esc');
    expect(!r.ok && r.reason).toBe('no-battery');
  });

  it('switches Betaflight -> ESC -> Betaflight with reboots', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    const toEsc = await mgr.switchMode('esc');
    expect(toEsc).toMatchObject({ ok: true, mode: 'esc' });
    const back = await mgr.switchMode('betaflight');
    expect(back.ok).toBe(true);
    expect(mgr.mode).toBe('betaflight');
    expect(fc.opens).toBe(3);
  });

  it('waits for the battery reading to settle after a reboot (no false 0S stop, no half voltage)', async () => {
    const { mgr } = setup({ bootReads: 3 });
    const first = await mgr.connect('betaflight');
    expect(first.ok).toBe(true);
    const toEsc = await mgr.switchMode('esc');
    expect(toEsc).toMatchObject({ ok: true, mode: 'esc', battery: { cellCount: 6, voltage: 24.84 } });
    const back = await mgr.switchMode('betaflight');
    expect(back.ok).toBe(true);
    if (!back.ok || back.mode !== 'betaflight') throw new Error();
    expect(back.identity.summary).toContain('6S battery at 24.84 V');
  });

  it('refuses to switch with unsaved changes', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    await mgr.runCommand('set p_roll = 48');
    const r = await mgr.switchMode('esc');
    expect(!r.ok && r.reason).toBe('unsaved');
    expect((await mgr.switchMode('esc', { discardUnsaved: true })).ok).toBe(true);
  });

  it('asks for a replug when the FC is stuck after ESC mode', async () => {
    const { mgr } = setup({ stuckAfterEscExit: true });
    await mgr.connect('esc');
    const r = await mgr.switchMode('betaflight');
    expect(!r.ok && r.reason).toBe('replug');
  });
});

describe('PID Tuning tab', () => {
  it('reads the tab values from dumps', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    const t = await mgr.readTuning();
    expect(t.activeProfile).toBe(0);
    expect(t.values).toMatchObject({ p_roll: '45', simplified_d_gain: '100', rates_type: 'ACTUAL', roll_srate: '67', gyro_lpf1_static_hz: '250', motor_output_limit: '92' });
  });
  it('applies slider edits with simplified_tuning apply, unsaved', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    const { values } = await mgr.readTuning();
    const r = await mgr.applyTuning(values, { ...values, simplified_d_gain: '115' });
    expect(r).toEqual({ applied: ['set simplified_d_gain = 115', 'simplified_tuning apply'], errors: [] });
    expect(fc.settings.simplified_d_gain.value).toBe('115');
    expect(fc.sliderApplies).toBe(1);
    expect(mgr.unsaved).toBe(true);
  });
  it('refuses locked settings and bad ranges, sending nothing; other profiles may be tuned', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    const { values } = await mgr.readTuning();
    expect((await mgr.applyTuning(values, { ...values, motor_output_limit: '100' })).errors[0]).toMatch(/locked/);
    expect((await mgr.applyTuning(values, { ...values, p_roll: '300' })).errors[0]).toMatch(/higher than 250/);
    expect((await mgr.applyTuning(values, { ...values, rates_type: 'FAST' })).errors[0]).toMatch(/one of/);
    expect(fc.settings.motor_output_limit.value).toBe('92');
    const other = setup({ profile: 1 });
    await other.mgr.connect('betaflight');
    const v1 = (await other.mgr.readTuning()).values;
    expect((await other.mgr.applyTuning(v1, { ...v1, p_roll: '50' })).errors).toEqual([]);
    expect(other.fc.settings.p_roll.value).toBe('50');
    expect((await other.mgr.applyTuning(v1, { ...v1, roll_srate: '70' })).errors).toEqual([]);
  });
});

describe('settings tabs, ports and modes', () => {
  it('reads config, features and allowed values from the FC', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    const c = await mgr.readConfig();
    expect(c.values.serialrx_provider).toBe('CRSF');
    expect(c.features.enabled).toContain('RX_SERIAL');
    expect(c.entries.some((e) => e.key === 'serial 0')).toBe(true);
    const m = await mgr.settingMeta(['serialrx_provider', 'craft_name']);
    expect(m.serialrx_provider.options).toContain('CRSF');
    expect(m.craft_name.string).toEqual({ min: 1, max: 16 });
  });
  it('applies checked settings and refuses bad ones', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    expect(await mgr.applySettings({ serialrx_provider: 'sbus' })).toEqual({ applied: ['set serialrx_provider = SBUS'], errors: [] });
    expect(fc.settings.serialrx_provider.value).toBe('SBUS');
    expect((await mgr.applySettings({ serialrx_provider: 'WIFI' })).errors[0]).toMatch(/one of/);
    expect((await mgr.applySettings({ craft_name: 'x'.repeat(20) })).errors[0]).toMatch(/at most 16/);
    expect((await mgr.applySettings({ motor_output_limit: '100' })).errors[0]).toMatch(/locked/);
  });
  it('applies ports and modes lines but never touches AUX3 slots', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    expect((await mgr.applyConfigLines(['aux 3 13 1 1800 2100 0 0'])).errors).toEqual([]);
    expect(fc.aux['3']).toBe('aux 3 13 1 1800 2100 0 0');
    expect((await mgr.applyConfigLines(['aux 2 0 0 900 900 0 0'])).errors[0]).toMatch(/camera control/);
    expect((await mgr.applyConfigLines(['aux 4 13 2 1800 2100 0 0'])).errors[0]).toMatch(/AUX3/);
    expect((await mgr.applyConfigLines(['defaults'])).errors[0]).toMatch(/isn't a change/);
    expect(fc.aux['2']).toBe('aux 2 32 2 1900 2100 0 0');
  });
});

describe('firmware flashing steps', () => {
  it('backs up, then reboots into the bootloader', async () => {
    const { mgr, fc, backups } = setup();
    await mgr.connect('betaflight');
    const r = await mgr.rebootToBootloader();
    expect(r.backupPath).toMatch(/_before-flash\.txt$/);
    expect(Object.keys(backups).some((n) => n.endsWith('_before-flash.txt'))).toBe(true);
    expect(fc.received).toContain('bl');
    expect(mgr.mode).toBe('disconnected');
  });

  it('refuses with unsaved changes', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    await mgr.runCommand('set p_roll = 50');
    await expect(mgr.rebootToBootloader()).rejects.toThrow(/not saved/);
    expect(fc.received).not.toContain('bl');
  });

  it('restores a backup without saving, skipping wipe and identity lines', async () => {
    const { mgr, fc } = setup();
    await mgr.connect('betaflight');
    const r = await mgr.restoreBackup('# comment\nboard_name SPEEDYBEEF405V4\ndefaults nosave\nset motor_output_limit = 92\nset p_roll = 61\nsave\n');
    expect(r.applied).toBe(2);
    expect(r.skipped).toEqual(['board_name SPEEDYBEEF405V4', 'defaults nosave', 'save']);
    expect(fc.settings.p_roll.value).toBe('61');
    expect(fc.received).not.toContain('save');
    expect(mgr.unsaved).toBe(true);
  });
});
