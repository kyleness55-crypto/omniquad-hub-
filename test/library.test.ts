import { describe, it, expect } from 'vitest';
import { parseDiff, compareDiffs, changesToCli, scopeLabel } from '../src/core/diff';
import { parseJournal, serializeEntry, noteForCommand } from '../src/core/journal';
import { classifyImport, dateFromBackupName, uniqueName, safeFileName, attentionItems } from '../src/core/library';

const before = `# diff all
# version
# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025 / 08:47:02 (77d01ba3b) MSP API: 1.46
# start the command batch
batch start
board_name SPEEDYBEEF405V4
manufacturer_id SPBE
feature -RX_PARALLEL_PWM
serial 0 64 115200 57600 0 115200
aux 0 0 0 1700 2100 0 0
set motor_output_limit = 92
profile 0
# profile 0
set simplified_dterm_filter_multiplier = 80
rateprofile 0
set roll_srate = 67
# restore original profile selection
profile 0
rateprofile 0
save
batch end`;

const after = before
  .replace('set simplified_dterm_filter_multiplier = 80', 'set simplified_dterm_filter_multiplier = 80\nset simplified_d_gain = 115')
  .replace('aux 0 0 0 1700 2100 0 0', 'aux 0 0 0 1800 2100 0 0')
  .replace('set roll_srate = 67\n', '');

describe('diff compare', () => {
  it('reads scopes and the board', () => {
    const d = parseDiff(before);
    expect(d.boardName).toBe('SPEEDYBEEF405V4');
    expect(d.firmwareLine).toContain('4.5.5');
    expect(d.entries.find((e) => e.key === 'simplified_dterm_filter_multiplier')?.scope).toBe('profile 0');
    expect(d.entries.find((e) => e.key === 'roll_srate')?.scope).toBe('rateprofile 0');
    expect(d.entries.find((e) => e.key === 'feature RX_PARALLEL_PWM')?.value).toBe('off');
    expect(d.entries.some((e) => e.key === 'save' || e.key === 'batch')).toBe(false);
  });
  it('says what changed in plain words', () => {
    const c = compareDiffs(parseDiff(before), parseDiff(after));
    expect(c).toHaveLength(3);
    expect(c[0]).toMatchObject({ key: 'aux 0', kind: 'changed', from: '0 0 1700 2100 0 0', to: '0 0 1800 2100 0 0' });
    expect(c[1].text).toBe('PID profile 0 (6S): simplified_d_gain set to 115 (was the default)');
    expect(c[2].text).toBe('Rates 0: roll_srate back to the default (was 67)');
    expect(changesToCli(c)).toContain('profile 0\nset simplified_d_gain = 115');
  });
  it('finds no changes in identical backups', () => {
    expect(compareDiffs(parseDiff(before), parseDiff(before))).toEqual([]);
  });
  it('labels profiles by battery', () => {
    expect(scopeLabel('profile 1')).toBe('PID profile 1 (4S)');
    expect(scopeLabel('global')).toBe('All batteries');
  });
});

describe('journal', () => {
  it('round-trips and skips damaged lines, newest first', () => {
    const text = serializeEntry({ at: '2026-11-29T10:00:00Z', kind: 'connect', text: 'a' }) + '{broken\n' + serializeEntry({ at: '2026-11-29T11:00:00Z', kind: 'note', text: 'b' });
    expect(parseJournal(text).map((e) => e.text)).toEqual(['b', 'a']);
  });
  it('notes changes and saves, not reads', () => {
    expect(noteForCommand('set simplified_d_gain = 115', 0)).toBe('Changed simplified_d_gain to 115 (profile 0 active), not saved yet');
    expect(noteForCommand('save')).toBe('Saved changes to the FC');
    expect(noteForCommand('get rpm_filter')).toBeUndefined();
    expect(noteForCommand('status')).toBeUndefined();
  });
});

describe('library', () => {
  it('classifies imports', () => {
    expect(classifyImport('LOG00007.BFL', '')).toBe('log');
    expect(classifyImport('anything.txt', 'H Product:Blackbox flight data recorder by Nicholas Sherlock')).toBe('log');
    expect(classifyImport('kyle_6s_fix_and_rates.txt', '# Kyle 5in\nprofile 0\nset x = 1')).toBe('backup');
    expect(classifyImport('diff.txt', '# diff all\n')).toBe('backup');
    expect(classifyImport('notes.txt', 'hello')).toBe('unknown');
    expect(classifyImport('photo.png', '')).toBe('unknown');
  });
  it('reads backup dates and avoids overwriting', () => {
    expect(dateFromBackupName('diff_2026-11-29_1629.txt')).toEqual(new Date(2026, 10, 29, 16, 29));
    expect(uniqueName('a.txt', new Set(['a.txt', 'a_2.txt']))).toBe('a_3.txt');
  });
  it('only accepts plain file names from the window', () => {
    expect(safeFileName('diff_2026-11-29_1629.txt')).toBe(true);
    expect(safeFileName('..\\..\\windows\\system.ini')).toBe(false);
    expect(safeFileName('../x')).toBe(false);
  });
  it('lists what needs attention', () => {
    const items = attentionItems({ now: new Date(2026, 10, 29), ownedParts: [{ brand: 'OVONIC', model: '6S 1100', category: 'battery', verified: false }, { brand: 'HM', model: 'ES24TX', category: 'radio', verified: false }], logsWaiting: 2 });
    expect(items.map((i) => i.text).join(' | ')).toMatch(/No backup yet.*Weigh these.*OVONIC 6S 1100\..*2 blackbox logs/);
    expect(items.some((i) => i.text.includes('ES24TX'))).toBe(false);
  });
});

import { TUNING_SETTINGS, optionsFor, actualRates, editsToLines } from '../src/core/tuning';
import { SETTINGS } from '../src/core/settings';
describe('tuning table', () => {
  it('only uses real Betaflight 4.5.5 settings', () => {
    expect(TUNING_SETTINGS.filter((n) => !SETTINGS[n])).toEqual([]);
  });
  it('has options for every lookup it shows', () => {
    expect(TUNING_SETTINGS.filter((n) => SETTINGS[n]?.lookup && !optionsFor(n))).toEqual([]);
  });
  it('works out ACTUAL rates in deg/s', () => {
    expect(actualRates({ rates_type: 'ACTUAL', roll_rc_rate: '20', roll_srate: '67', roll_expo: '54' }, 'roll')).toEqual({ centerDps: 200, maxDps: 670, expo: 0.54 });
  });
  it('skips unchanged values', () => {
    expect(editsToLines({ p_roll: '45' }, { p_roll: '45' }, 0).lines).toEqual([]);
  });
});

import { parseGet, checkEdit, parseFeatures, ALL_TAB_SETTINGS } from '../src/core/tabs';
import { parseSerial, serialLine, checkPorts, describeMask, parseAux, checkAuxEdits, decodeOsdPos, encodeOsdPos, FN } from '../src/core/portsmodes';
describe('settings tabs helpers', () => {
  it('only uses real 4.5.5 settings', () => {
    expect(ALL_TAB_SETTINGS.filter((n) => !SETTINGS[n])).toEqual([]);
  });
  it('parses get output with several matches', () => {
    const g = parseGet('failsafe_delay = 15\nAllowed range: 1 - 200\nDefault value: 15\n\nfailsafe_procedure = DROP\nAllowed values: AUTO-LAND, DROP, GPS-RESCUE\n');
    expect(g.failsafe_delay).toMatchObject({ value: '15', min: 1, max: 200 });
    expect(g.failsafe_procedure.options).toEqual(['AUTO-LAND', 'DROP', 'GPS-RESCUE']);
  });
  it('checks edits', () => {
    expect(checkEdit('failsafe_delay', '300', { locked: false, min: 1, max: 200 }, 0).error).toMatch(/higher than 200/);
    expect(checkEdit('failsafe_procedure', 'drop', { locked: false, options: ['AUTO-LAND', 'DROP'] }, 0).line).toBe('set failsafe_procedure = DROP');
    expect(checkEdit('auto_profile_cell_count', '0', undefined, 0).error).toMatch(/locked/);
    expect(checkEdit('anti_gravity_gain', '80', undefined, 1).line).toBe('set anti_gravity_gain = 80');
  });
  it('parses features', () => {
    expect(parseFeatures('Enabled: RX_SERIAL OSD\nAvailable: GPS LED_STRIP').enabled).toEqual(['RX_SERIAL', 'OSD']);
  });
});
describe('ports', () => {
  it('round-trips and describes serial lines', () => {
    const p = parseSerial('serial 0 2048 115200 57600 0 115200')!;
    expect(p.name).toBe('UART1');
    expect(describeMask(p.mask)).toEqual(['VTX (SmartAudio)']);
    expect(serialLine(p)).toBe('serial 0 2048 115200 57600 0 115200');
  });
  it('protects USB MSP and a single serial RX', () => {
    const vcp = parseSerial('serial 20 1 115200 57600 0 115200')!;
    const u1 = parseSerial('serial 0 64 115200 57600 0 115200')!;
    const u2 = parseSerial('serial 1 64 115200 57600 0 115200')!;
    expect(checkPorts([{ ...vcp, mask: 0 }])[0]).toMatch(/USB VCP must keep MSP/);
    expect(checkPorts([vcp, u1, u2])[0]).toMatch(/Only one port/);
    expect(checkPorts([vcp, { ...u1, mask: FN.BLACKBOX | FN.VTX_SMARTAUDIO }])[0]).toMatch(/only one peripherals/);
  });
});
describe('modes', () => {
  it('locks AUX3 and checks ranges', () => {
    const cur = ['aux 0 0 0 1700 2100 0 0', 'aux 2 32 2 1900 2100 0 0', 'aux 3 0 0 900 900 0 0'].map((l) => parseAux(l)!);
    const r = checkAuxEdits(cur, [
      { ...cur[0], start: 1800 },
      { ...cur[1], start: 1500 },
      { ...cur[2], modeId: 13, channel: 2, start: 1800, end: 2100 },
    ]);
    expect(r.lines).toEqual(['aux 0 0 0 1800 2100 0 0']);
    expect(r.errors).toHaveLength(2);
    expect(checkAuxEdits(cur, [{ ...cur[0], start: 1710 }]).errors[0]).toMatch(/steps of 25/);
  });
});
describe('osd positions', () => {
  it('decodes and encodes 4.5 positions', () => {
    const v = encodeOsdPos(12, 10, true);
    expect(decodeOsdPos(v)).toEqual({ x: 12, y: 10, visible: true });
    expect(decodeOsdPos(encodeOsdPos(40, 3, false))).toEqual({ x: 40, y: 3, visible: false });
    expect(encodeOsdPos(1, 1, true, 0x1000) & 0x1000).toBe(0x1000);
  });
});
