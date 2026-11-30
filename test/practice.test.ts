import { describe, it, expect } from 'vitest';
import { ConnectionManager } from '../src/core/connection';
import { PracticeFc, PracticeSnapshot } from '../src/core/practice';
import { PROFILE_SETTINGS } from '../src/core/settings';

const VERSION = '# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025 / 08:47:02 (77d01ba3b) MSP API: 1.46\n# config rev: 1234567\n# board: manufacturer_id: SPBE, board_name: SPEEDYBEEF405V4';
const DIFF = `# diff all\n\n# version\n# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025\n\nboard_name SPEEDYBEEF405V4\nfeature -AIRMODE\nserial 0 64 115200 57600 0 115200\naux 0 0 0 1700 2100 0 0\naux 1 1 3 1300 2100 0 0\naux 2 32 2 1900 2100 0 0\nset motor_output_limit = 92\n\nprofile 0\nset simplified_d_gain = 115\nset simplified_master_multiplier = 105\nset simplified_feedforward_gain = 110\n\nrateprofile 0\nset rates_type = ACTUAL\n`;

function setup(snap: PracticeSnapshot) {
  const fc = new PracticeFc(snap);
  const saved: Record<string, unknown>[] = [];
  const mgr = new ConnectionManager({
    listPorts: async () => fc.listPorts(),
    openPort: async () => fc.transport(),
    sleep: async () => fc.tick(),
    now: () => new Date(2026, 10, 29, 18, 0),
    saveBackup: async () => '',
    profileSettings: PROFILE_SETTINGS,
    rebootTimeoutMs: 2000,
    onSnapshot: (p) => saved.push(p),
  });
  return { fc, mgr, saved };
}

describe('practice mode', () => {
  it('connects to a pretend quad built from the latest backup', async () => {
    const { fc, mgr } = setup({ diff: DIFF, version: VERSION, at: '2026-11-29' });
    expect(fc.complete).toBe(false);
    const r = await mgr.connect('betaflight');
    expect(r.ok).toBe(true);
    const cfg = await mgr.readConfig();
    expect(cfg.values.motor_output_limit).toBe('92');
    expect(cfg.values.rates_type).toBe('ACTUAL');
    expect(cfg.values.simplified_d_gain).toBe('115');
    expect(cfg.features.enabled).not.toContain('AIRMODE');
    expect(Object.keys(cfg.values).length).toBeGreaterThan(400); // placeholders fill the rest
    const meta = await mgr.settingMeta(['rates_type', 'motor_output_limit']);
    expect(meta.rates_type.options).toContain('ACTUAL');
  });

  it('keeps changes only when saved, like a real FC', async () => {
    const { fc, mgr } = setup({ diff: DIFF, version: VERSION });
    await mgr.connect('betaflight');
    const a = await mgr.applySettings({ craft_name: 'PRACTICE' });
    expect(a.errors).toEqual([]);
    expect(fc.dirty).toBe(true);
    await mgr.disconnect(); // exit = reboot without save
    await mgr.connect('betaflight');
    expect((await mgr.readConfig(true)).values.craft_name).not.toBe('PRACTICE');
    await mgr.applySettings({ craft_name: 'PRACTICE' });
    await mgr.runCommand('save', { confirmed: true });
    await mgr.connect('betaflight');
    expect((await mgr.readConfig(true)).values.craft_name).toBe('PRACTICE');
  });

  it('rejects bad values the way Betaflight does', async () => {
    const { mgr } = setup({ diff: DIFF, version: VERSION });
    await mgr.connect('betaflight');
    expect((await mgr.runCommand('set rates_type = FAST', { confirmed: true })).output).toMatch(/INVALID VALUE/);
    expect((await mgr.runCommand('set gyro_lpf1_static_hz = 5000', { confirmed: true })).output).toMatch(/OUT OF RANGE/);
  });

  it('sliders recalculate PIDs like Betaflight 4.5 (Kyle\'s 105/115/110)', async () => {
    const { mgr } = setup({ diff: DIFF, version: VERSION });
    await mgr.connect('betaflight');
    await mgr.runCommand('simplified_tuning apply', { confirmed: true });
    const v = (await mgr.readTuning()).values;
    expect([v.p_roll, v.p_pitch, v.d_roll, v.d_pitch, v.d_min_roll, v.f_roll, v.f_pitch]).toEqual(['47', '49', '48', '55', '36', '138', '144']);
  });

  it('live view moves the sticks and follows the practice switches', async () => {
    const { fc, mgr } = setup({ diff: DIFF, version: VERSION });
    await mgr.connect('betaflight');
    await mgr.startLive();
    fc.auxValue = [1800, 1000, 1000, 1000]; // AUX1 high = ARM range
    const s = await mgr.liveSample();
    expect(s.channels[4]).toBe(1800);
    expect(s.activeModes).toContain(0);
    fc.auxValue = [1000, 1500, 1000, 1000]; // AUX2 mid = ANGLE (aux 1 1 3 ... uses AUX4) -> not active
    expect((await mgr.liveSample()).activeModes).not.toContain(1);
    await mgr.stopLive();
  });

  it('a real connection feeds the snapshot', async () => {
    const { mgr, saved } = setup({ diff: DIFF, version: VERSION });
    await mgr.connect('betaflight');
    await mgr.readConfig();
    await mgr.settingMeta(['rates_type']);
    const merged = Object.assign({}, ...saved);
    expect(merged.diff).toContain('motor_output_limit');
    expect(merged.dumpMaster).toContain('set gyro_lpf1_static_hz');
    expect(merged.feature).toMatch(/Enabled:/);
    expect(merged.gets.rates_type).toMatch(/Allowed values/);
    // ...and a practice FC built from that snapshot has every setting.
    const fc2 = new PracticeFc(merged);
    expect(fc2.complete).toBe(true);
  });
});
