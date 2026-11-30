import { describe, it, expect } from 'vitest';
import { pickFcPort } from '../src/core/ports';
import { checkIdentity, parseStatus, parseVersion } from '../src/core/identity';
import { checkCommand, checkAuxAgainstCurrent } from '../src/core/policy';
import { PROFILE_SETTINGS, SETTINGS, checkRange } from '../src/core/settings';
import { encodeMspV1, decodeMspV1, parseBatteryState } from '../src/core/msp';
import { crc16Xmodem, encodeFourWay, decodeFourWay, FOURWAY } from '../src/core/fourway';
import { backupFileName } from '../src/core/backup';
import { cleanOutput } from '../src/core/cli';

const VERSION = '# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025 / 08:47:02 (77d01ba3b) MSP API: 1.46\n# config rev: 1234567\n# board: manufacturer_id: SPBE, board_name: SPEEDYBEEF405V4';
const status = (centi: number, cells: number) => `CPU:12%, cycle time: 125\nVoltage: ${centi} * 0.01V (${cells}S battery - OK)\nArming disable flags: RXLOSS CLI`;

describe('port detection', () => {
  it('picks the STM32 virtual COM port', () => {
    const r = pickFcPort([{ path: 'COM1' }, { path: 'COM7', vendorId: '0483', productId: '5740' }]);
    expect(r.kind === 'found' && r.port.path).toBe('COM7');
  });
  it('finds the IDs inside a Windows PnP id', () => {
    const r = pickFcPort([{ path: 'COM4', pnpId: 'USB\\VID_0483&PID_5740\\0x00000001' }]);
    expect(r.kind).toBe('found');
  });
  it('explains when nothing is plugged in', () => {
    const r = pickFcPort([{ path: 'COM1' }]);
    expect(r.kind).toBe('none');
  });
  it('asks when two FCs are plugged in', () => {
    const fc = { vendorId: '0483', productId: '5740' };
    expect(pickFcPort([{ path: 'COM3', ...fc }, { path: 'COM5', ...fc }]).kind).toBe('ambiguous');
  });
});

describe('identity check', () => {
  it('parses version and board', () => {
    const v = parseVersion(VERSION)!;
    expect(v).toMatchObject({ firmware: 'Betaflight', target: 'STM32F405', version: '4.5.5', boardName: 'SPEEDYBEEF405V4', mspApi: '1.46' });
  });
  it('parses status', () => {
    expect(parseStatus(status(2484, 6))).toMatchObject({ voltage: 24.84, cellCount: 6, cpuLoadPercent: 12, armingDisableFlags: ['RXLOSS', 'CLI'] });
  });
  it('accepts a healthy 6S connect on profile 0', () => {
    const r = checkIdentity(VERSION, status(2484, 6), 'profile 0');
    expect(r.problems).toEqual([]);
    expect(r.readOnly).toBe(false);
    expect(r.summary).toBe('Connected to SPEEDYBEEF405V4, Betaflight 4.5.5, 6S battery at 24.84 V, profile 0 active');
  });
  it('stops on the battery-after-USB 1S reading', () => {
    const r = checkIdentity(VERSION, status(2484, 1), 'profile 0');
    expect(r.problems[0].level).toBe('stop');
    expect(r.problems[0].message).toMatch(/battery went in after USB/);
  });
  it('warns on USB power only but still connects', () => {
    const r = checkIdentity(VERSION, status(480, 0), 'profile 0');
    expect(r.problems.map((p) => p.level)).toEqual(['warn']);
    expect(r.batteryOk).toBe(false);
  });
  it('warns on USB power when a non-6S profile is active', () => {
    const r = checkIdentity(VERSION, status(480, 0), 'profile 3');
    expect(r.problems.map((p) => p.message).join(' ')).toMatch(/PID profile 3 is active, not your main profile 0 \(6S\)/);
    expect(checkIdentity(VERSION, status(480, 0), 'profile 0').problems.length).toBe(1);
  });
  it('warns when 6S but profile 1 is active', () => {
    const r = checkIdentity(VERSION, status(2484, 6), 'profile 1');
    expect(r.problems[0].message).toMatch(/profile 1 is active/);
  });
  it('goes read only on other firmware versions', () => {
    const r = checkIdentity(VERSION.replace('4.5.5', '2025.12.1'), status(2484, 6), 'profile 0');
    expect(r.readOnly).toBe(true);
  });
});

describe('policy (Kyle\'s rules)', () => {
  const ctx = { activeProfile: 0, profileSettings: PROFILE_SETTINGS, readOnly: false };
  it('locks protected settings', () => {
    for (const s of ['motor_output_limit', 'motor_output_reordering', 'auto_profile_cell_count']) {
      expect(checkCommand(`set ${s} = 100`, ctx).verdict).toBe('deny');
    }
  });
  it('allows reading a protected setting', () => {
    expect(checkCommand('get motor_output_limit', ctx).verdict).toBe('allow');
    expect(checkCommand('set motor_output_limit', ctx).verdict).toBe('allow');
  });
  it('tunes any PID profile (Kyle chose this 2026-11-30)', () => {
    expect(checkCommand('set p_roll = 50', ctx).verdict).toBe('allow');
    expect(checkCommand('set p_roll = 50', { ...ctx, activeProfile: 3 }).verdict).toBe('allow');
    expect(checkCommand('profile 2', ctx).verdict).toBe('allow');
    expect(checkCommand('set gyro_lpf1_static_hz = 250', { ...ctx, activeProfile: 1 }).verdict).toBe('allow'); // global setting
  });
  it('needs a confirm for save, motor spin and msc', () => {
    expect(checkCommand('save', ctx).verdict).toBe('confirm');
    expect(checkCommand('motor 0 1100', ctx).verdict).toBe('confirm');
    expect(checkCommand('msc', ctx).verdict).toBe('confirm');
  });
  it('blocks dangerous commands outright', () => {
    for (const c of ['bl', 'dfu', 'escprog sk 0', 'dshotprog 0 1']) expect(checkCommand(c, ctx).verdict).toBe('deny');
    expect(checkCommand('defaults', ctx).verdict).toBe('confirm');
  });
  it('locks AUX3 camera modes', () => {
    expect(checkCommand('aux 5 32 2 900 1300 0 0', ctx).verdict).toBe('deny');
    expect(checkAuxAgainstCurrent('aux 5 0 0 900 1300 0 0', new Set([5])).verdict).toBe('deny');
  });
  it('blocks writes in read-only mode', () => {
    expect(checkCommand('set p_roll = 50', { ...ctx, readOnly: true }).verdict).toBe('deny');
    expect(checkCommand('diff all', { ...ctx, readOnly: true }).verdict).toBe('allow');
  });
});

describe('settings table', () => {
  it('has the 4.5.5 table with ranges', () => {
    expect(Object.keys(SETTINGS).length).toBe(680);
    expect(SETTINGS.p_roll).toMatchObject({ scope: 'profile', min: 0, max: 250 });
    expect(SETTINGS.rpm_filter_q).toMatchObject({ scope: 'master', min: 250, max: 3000 });
    expect(SETTINGS.roll_srate.scope).toBe('rateprofile');
    expect(checkRange('rpm_filter_q', 4000)).toMatch(/higher than 3000/);
    expect(checkRange('p_roll', 45)).toBeUndefined();
  });
});

describe('MSP and 4-way framing', () => {
  it('encodes MSP v1 like Betaflight expects', () => {
    expect(Array.from(encodeMspV1(245))).toEqual([0x24, 0x4d, 0x3c, 0, 245, 245]);
  });
  it('decodes a reply after junk bytes', () => {
    const r = encodeMspV1(245, new Uint8Array([4]));
    r[2] = 0x3e;
    const { frame } = decodeMspV1(new Uint8Array([1, 2, ...r]));
    expect(frame).toMatchObject({ cmd: 245, error: false });
    expect(frame!.payload[0]).toBe(4);
  });
  it('reads battery state', () => {
    expect(parseBatteryState(new Uint8Array([6, 0, 0, 248, 0, 0, 0, 0, 0, 0xb4, 0x09]))).toEqual({ cellCount: 6, voltage: 24.84, state: 0 });
  });
  it('computes CRC16-XMODEM', () => {
    expect(crc16Xmodem(Buffer.from('123456789'))).toBe(0x31c3);
  });
  it('builds the 4-way exit frame like esc-configurator', () => {
    const f = encodeFourWay(FOURWAY.InterfaceExit);
    expect(Array.from(f.slice(0, 6))).toEqual([0x2f, 0x34, 0, 0, 1, 0]);
    expect(f.length).toBe(8);
  });
  it('round-trips a 4-way reply', () => {
    const body = new Uint8Array([0x2e, 0x30, 0, 0, 1, 0, 0]);
    const crc = crc16Xmodem(body);
    const { reply } = decodeFourWay(new Uint8Array([...body, crc >> 8, crc & 0xff]));
    expect(reply).toMatchObject({ cmd: 0x30, ack: 0 });
  });
});

describe('helpers', () => {
  it('names backups by local date and time', () => {
    expect(backupFileName(new Date(2026, 10, 29, 15, 42))).toBe('diff_2026-11-29_1542.txt');
  });
  it('cleans CLI output', () => {
    expect(cleanOutput('profile\r\nprofile 0\r\n\r\n# ', 'profile')).toBe('profile 0');
  });
});
