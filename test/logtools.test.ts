import { describe, it, expect } from 'vitest';
import { analyzeLog, viewerData, welch, findPeaks } from '../src/core/analysis';
import { BlackboxLog } from '../src/core/blackbox';
import { planEscRestore, parseEscSettings } from '../src/core/esc';
import { ConnectionManager } from '../src/core/connection';
import { PROFILE_SETTINGS } from '../src/core/settings';
import { FakeFc, bluejayBlock } from './fake-fc';

/** 10 s at 1 kHz: hovering at 50 % throttle, gyro noise at 200 Hz (unfiltered) and a little at 200 Hz after filters. */
function fakeLog(): BlackboxLog {
  const fields = ['time', 'setpoint[0]', 'setpoint[1]', 'setpoint[2]', 'setpoint[3]', 'gyroADC[0]', 'gyroADC[1]', 'gyroADC[2]', 'gyroUnfilt[0]', 'gyroUnfilt[1]', 'gyroUnfilt[2]', 'motor[0]', 'motor[1]', 'motor[2]', 'motor[3]', 'vbatLatest'];
  const frames: Int32Array[] = [];
  for (let i = 0; i < 10000; i++) {
    const t = i / 1000;
    const move = Math.round(100 * Math.sin(2 * Math.PI * 0.5 * t));
    const n = Math.sin(2 * Math.PI * 200 * t);
    frames.push(Int32Array.from([i * 1000, move, move, 0, 500, move + Math.round(2 * n), move + Math.round(2 * n), 0, move + Math.round(30 * n), move + Math.round(30 * n), Math.round(10 * n), 1000, 1000, 1000, 1000, 2400]));
  }
  return { index: 0, headers: { motorOutput: '48,2047' }, fields, frames, events: [], stats: { iFrames: 0, pFrames: 0, slowFrames: 0, corrupt: 0, bytes: 0 } };
}

describe('noise spectrum', () => {
  it('finds a 200 Hz peak before and after the filters', () => {
    const r = analyzeLog(fakeLog(), 'test');
    const s = r.spectrum!;
    expect(s.nyquist).toBe(500);
    expect(s.axes).toHaveLength(3);
    expect(s.axes[0].unfiltered).toBeDefined();
    expect(Math.abs(s.peaks[0].hz - 200)).toBeLessThan(5);
    expect(s.peaks[0].source).toBe('unfiltered');
    const i = s.freqs.findIndex((f) => f >= 199);
    expect(s.axes[0].unfiltered![i]).toBeGreaterThan(s.axes[0].filtered[i] * 5);
    expect(s.heat!.values.length).toBe(20);
    const row = s.heat!.values.findIndex((r0) => r0.some((v) => v > 0));
    expect(row).toBe(10); // 50 % throttle
    expect(r.checks.some((c) => /200 Hz/.test(c.title))).toBe(true);
  });
  it('welch ignores time on the ground', () => {
    const x = new Float64Array(4096).map((_, i) => Math.sin(i));
    expect(welch(x, new Uint8Array(4096))).toBeUndefined();
    expect(findPeaks([1, 1, 1, 5, 1, 1, 1, 1], [0, 100, 200, 300, 400, 500, 600, 700])).toEqual([{ hz: 300, amp: 5 }]);
    expect(findPeaks([1, 1, 1, 2, 1, 1, 1, 1], [0, 100, 200, 300, 400, 500, 600, 700])).toEqual([]);
  });
});

describe('log viewer data', () => {
  it('thins the log to ~250 Hz and converts motors to %', () => {
    const v = viewerData(fakeLog());
    expect(v.rateHz).toBe(250);
    expect(v.t.length).toBe(2500);
    expect(v.t[1]).toBeCloseTo(0.004, 6);
    expect(v.motors[0][0]).toBeCloseTo(47.6, 1);
    expect(v.throttle[0]).toBe(50);
    expect(v.vbat[0]).toBe(24);
  });
});

describe('ESC restore', () => {
  it('puts settings and song back but never the motor direction', () => {
    const now = Uint8Array.from(bluejayBlock(2));
    now[0x15] = 3; // timing changed since the backup
    now[0x80] = 77;
    const info = parseEscSettings(1, now);
    const saved = bluejayBlock(1);
    const p = planEscRestore(info, { raw: saved, layout: info.layout, firmware: 'Bluejay' });
    expect(p.errors).toEqual([]);
    expect(p.newBytes[0x15]).toBe(4);
    expect(p.newBytes[0x0b]).toBe(2); // direction kept
    expect(p.newBytes[0x80]).toBe(saved[0x80]);
    expect(p.changes.join(' ')).toMatch(/Motor Timing/);
    expect(p.changes.join(' ')).toMatch(/startup song/);
  });
  it('refuses a backup from another version or layout', () => {
    const info = parseEscSettings(0, Uint8Array.from(bluejayBlock()));
    const other = bluejayBlock();
    other[1] = 20;
    expect(planEscRestore(info, { raw: other, layout: info.layout, firmware: 'Bluejay' }).errors[0]).toMatch(/different Bluejay version/);
    expect(planEscRestore(info, { raw: bluejayBlock(), layout: 'A-H-5', firmware: 'Bluejay' }).errors[0]).toMatch(/A-H-5/);
  });
});

describe('restore a whole backup', () => {
  function setup() {
    const fc = new FakeFc({});
    const saved: Record<string, string> = {};
    const mgr = new ConnectionManager({
      listPorts: async () => fc.listPorts(),
      openPort: async () => fc.transport(),
      sleep: async () => fc.tick(),
      now: () => new Date(2026, 10, 30, 8, 0),
      saveBackup: async (n, t) => {
        saved[n] = t;
        return n;
      },
      profileSettings: PROFILE_SETTINGS,
      rebootTimeoutMs: 2000,
    });
    return { fc, mgr, saved };
  }
  const backup = ['# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025', 'board_name SPEEDYBEEF405V4', 'aux 0 0 0 1700 2100 0 0', 'aux 5 35 2 1300 1700 0 0', 'set motor_output_limit = 100', 'set dyn_idle_min_rpm = 35', 'profile 0', 'set p_roll = 50', 'save'].join('\n');

  it('goes to defaults, sends the backup unsaved, and keeps locked settings', async () => {
    const { fc, mgr, saved } = setup();
    await mgr.connect('betaflight');
    const r = await mgr.restoreFullBackup(backup);
    expect(Object.keys(saved).some((n) => n.endsWith('_before-restore.txt'))).toBe(true);
    const sent = fc.received;
    expect(sent).toContain('defaults nosave');
    expect(sent.indexOf('defaults nosave')).toBeLessThan(sent.indexOf('set p_roll = 50'));
    expect(sent).not.toContain('set motor_output_limit = 100');
    expect(sent).not.toContain('aux 5 35 2 1300 1700 0 0');
    expect(sent).not.toContain('save');
    expect(sent.slice(sent.indexOf('set p_roll = 50'))).toContain('set motor_output_limit = 92');
    expect(r.kept.join(' ')).toMatch(/AUX3/);
    expect(r.kept.join(' ')).toMatch(/motor_output_limit/);
    expect(mgr.unsaved).toBe(true);
  });
  it('refuses another board or Betaflight version', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('betaflight');
    await expect(mgr.restoreFullBackup(backup.replace('SPEEDYBEEF405V4', 'MATEKF405'))).rejects.toThrow(/MATEKF405/);
    await expect(mgr.restoreFullBackup(backup.replace('4.5.5', '4.4.3'))).rejects.toThrow(/4\.4/);
    expect(fc.received).not.toContain('defaults nosave');
  });
});
