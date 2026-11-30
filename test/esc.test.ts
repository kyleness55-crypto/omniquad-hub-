import { describe, it, expect } from 'vitest';
import { ConnectionManager } from '../src/core/connection';
import { PROFILE_SETTINGS } from '../src/core/settings';
import { melodyToRtttl, mismatchedSettings, parseEscSettings, parseInitFlash } from '../src/core/esc';
import { FOURWAY } from '../src/core/fourway';
import { FakeFc, bluejayBlock } from './fake-fc';

function setup(escCount = 4) {
  const fc = new FakeFc({ escCount });
  const mgr = new ConnectionManager({
    listPorts: async () => fc.listPorts(),
    openPort: async () => fc.transport(),
    sleep: async () => fc.tick(),
    now: () => new Date(2026, 10, 29, 17, 0),
    saveBackup: async (n) => n,
    profileSettings: PROFILE_SETTINGS,
    rebootTimeoutMs: 2000,
  });
  return { fc, mgr };
}

describe('ESC settings (Bluejay)', () => {
  it('parses a Bluejay settings block like ESC Configurator', () => {
    const e = parseEscSettings(0, Uint8Array.from(bluejayBlock()));
    expect(e).toMatchObject({ firmware: 'Bluejay', version: '0.21', layout: 'J-H-70', mcu: 'EFM8B21', layoutRevision: 208, known: true });
    const get = (n: string) => e.settings.find((s) => s.name === n)?.text;
    expect(get('COMMUTATION_TIMING')).toBe('22.5° (MediumHigh)');
    expect(get('DEMAG_COMPENSATION')).toBe('High');
    expect(get('TEMPERATURE_PROTECTION')).toBe('140 C');
    expect(get('MOTOR_DIRECTION')).toBe('Normal');
    expect(get('STARTUP_POWER_MAX')).toBe('1048');
    expect(get('RPM_POWER_SLOPE')).toBe('9x');
    // Bluejay 0.21 (layout 208): same list as ESC Configurator, no PWM, dithering or startup beep settings
    expect(e.settings.map((s) => s.name)).toEqual(['STARTUP_POWER_MIN', 'STARTUP_POWER_MAX', 'TEMPERATURE_PROTECTION', 'COMMUTATION_TIMING', 'DEMAG_COMPENSATION', 'RPM_POWER_SLOPE', 'BEEP_STRENGTH', 'BEACON_STRENGTH', 'BEACON_DELAY', 'BRAKE_ON_STOP', 'BRAKING_STRENGTH', 'POWER_RATING', 'FORCE_EDT_ARM', 'MOTOR_DIRECTION', 'LED_CONTROL']);
    expect(e.settings.find((s) => s.name === 'MOTOR_DIRECTION')!.editable).toBe(false);
  });

  it('reads the init reply', () => {
    expect(parseInitFlash(Uint8Array.from([0xb2, 0xe8, 0, 1]))).toMatchObject({ signature: 0xe8b2, silabs: true });
    expect(parseInitFlash(Uint8Array.from([0x1f, 0x06, 0, 4])).silabs).toBe(false);
  });

  it('turns the startup melody into RTTTL', () => {
    const r = melodyToRtttl([0, 125, 5, 4, 200, 60, 200, 45, 0, 0], 'ESC1');
    expect(r).toMatch(/^ESC1:b=125,o=5,d=4:/);
    expect(r.split(':')[2].split(',').length).toBeGreaterThanOrEqual(2);
    expect(melodyToRtttl(new Array(128).fill(0xff), 'X')).toBe('X:b=100,o=4,d=1:');
  });

  it('flags settings that differ between ESCs, but not motor direction', () => {
    const a = parseEscSettings(0, Uint8Array.from(bluejayBlock(1)));
    const b = parseEscSettings(1, Uint8Array.from(bluejayBlock(2)));
    expect(mismatchedSettings([a, b])).toEqual([]);
    const c = bluejayBlock();
    c[0x15] = 3;
    expect(mismatchedSettings([a, parseEscSettings(2, Uint8Array.from(c))])).toEqual(['Motor Timing']);
  });

  it('reads all 4 ESCs over 4-way without writing anything', async () => {
    const { fc, mgr } = setup();
    expect((await mgr.connect('esc')).ok).toBe(true);
    const escs = await mgr.readEscs();
    expect(escs).toHaveLength(4);
    expect(escs.every((e) => e.info?.firmware === 'Bluejay')).toBe(true);
    expect(escs.map((e) => e.info!.settings.find((s) => s.name === 'MOTOR_DIRECTION')!.text)).toEqual(['Normal', 'Reversed', 'Reversed', 'Normal']);
    const allowed: number[] = [FOURWAY.DeviceInitFlash, FOURWAY.DeviceRead];
    expect(fc.fourWayCmds.every((c) => allowed.includes(c))).toBe(true);
  });

  it('needs ESC mode', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    await expect(mgr.readEscs()).rejects.toThrow(/ESC mode/);
  });
});

describe('live view (Receiver / Modes)', () => {
  it('leaves the CLI, reads sticks and active modes, then goes back to the CLI without another reboot', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('betaflight');
    const opensBefore = fc.opens;
    await mgr.startLive();
    expect(fc.opens).toBe(opensBefore + 1); // one reboot
    const s = await mgr.liveSample();
    expect(s.channels.slice(0, 5)).toEqual([1500, 1500, 1000, 1500, 1800]);
    expect(s.activeModes).toEqual([1]);
    const cfg = await mgr.readConfig(true); // any CLI read re-enters the CLI
    expect(mgr.live).toBe(false);
    expect(cfg.activeProfile).toBe(0);
    expect(fc.opens).toBe(opensBefore + 1);
  });

  it('refuses while changes are unsaved', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    mgr.unsaved = true;
    await expect(mgr.startLive()).rejects.toThrow(/not saved/);
  });
});

describe('song editor', () => {
  it('turns RTTTL into the ESC format and back', async () => {
    const { rtttlToMelody, MELODY_PRESETS } = await import('../src/core/esc');
    for (const p of MELODY_PRESETS) {
      const r = rtttlToMelody(p.rtttl);
      expect(r.errors).toEqual([]);
      expect(r.bytes).toHaveLength(128);
      const back = melodyToRtttl(r.bytes, 'X');
      expect(back).toMatch(/^X:b=\d+,o=\d,d=\d+:.+/);
    }
    const r = rtttlToMelody('Rise:b=160,o=5,d=8:c,e,g,4c6');
    expect(melodyToRtttl(r.bytes, 'Rise')).toBe('Rise:b=160,o=5,d=8:c,e,g,4c6');
  });
  it('explains mistakes in plain words', async () => {
    const { rtttlToMelody } = await import('../src/core/esc');
    expect(rtttlToMelody('no colons').errors[0]).toMatch(/3 parts/);
    expect(rtttlToMelody('T:b=100,o=5,d=8:c,zz').errors[0]).toMatch(/isn't a note/);
    expect(rtttlToMelody('T:b=25,o=5,d=1:' + Array(40).fill('c').join(',')).errors.join(' ')).toMatch(/too long/);
  });
});

describe('writing ESC settings', () => {
  it('allows Power Rating 1S (for 1S builds) with a note, and motor direction when the profile does not lock it', async () => {
    const { planEscWrite } = await import('../src/core/esc');
    const { setQuadProfile, EMPTY_PROFILE } = await import('../src/core/quadprofile');
    const info = parseEscSettings(0, Uint8Array.from(bluejayBlock()));
    expect(planEscWrite(info, { POWER_RATING: 1 }).changes.join(' ')).toMatch(/only for 1S quads/);
    expect(planEscWrite(info, { MOTOR_DIRECTION: 2 }).errors.join(' ')).toMatch(/locked/);
    setQuadProfile(EMPTY_PROFILE);
    const info2 = parseEscSettings(0, Uint8Array.from(bluejayBlock()));
    const p = planEscWrite(info2, { MOTOR_DIRECTION: 2 });
    expect(p.errors).toEqual([]);
    expect(p.newBytes[0x0b]).toBe(2);
  });
  it('plans only the edited bytes and refuses locked or bad values', async () => {
    const { planEscWrite } = await import('../src/core/esc');
    const info = parseEscSettings(0, Uint8Array.from(bluejayBlock()));
    const p = planEscWrite(info, { COMMUTATION_TIMING: 3, STARTUP_POWER_MAX: 1100, MOTOR_DIRECTION: 2, BEACON_DELAY: 9 });
    expect(p.changes).toEqual(['ESC 1: Motor Timing 22.5° (MediumHigh) → 15° (Medium)', 'ESC 1: Maximum Startup Power (Protection) 1048 → 1100']);
    expect(p.errors.join(' ')).toMatch(/Motor Direction is locked/);
    expect(p.errors.join(' ')).toMatch(/Beacon Delay can't be 9/);
    const diff = p.newBytes.map((b, i) => (b !== p.oldBytes[i] ? i : -1)).filter((i) => i >= 0);
    expect(diff).toEqual([0x07, 0x15]);
    expect(p.newBytes[0x07]).toBe(25);
  });

  it('writes, reads back and only touches the settings page', async () => {
    const { planEscWrite } = await import('../src/core/esc');
    const { fc, mgr } = setup();
    await mgr.connect('esc');
    const escs = await mgr.readEscs();
    const plans = escs.map((e) => planEscWrite(e.info!, { TEMPERATURE_PROTECTION: 6 }, 'Rise:b=160,o=5,d=8:c,e,g,4c6'));
    const r = await mgr.writeEscs(plans);
    expect(r.every((x) => x.ok)).toBe(true);
    expect(r[0].info!.settings.find((s) => s.name === 'TEMPERATURE_PROTECTION')!.text).toBe('130 C');
    expect(r[2].info!.melody!.rtttl).toBe('ESC3:b=160,o=5,d=8:c,e,g,4c6');
    expect(fc.escEeprom[1][0x0b]).toBe(2); // direction untouched
    const allowed: number[] = [FOURWAY.DeviceInitFlash, FOURWAY.DeviceRead, FOURWAY.DevicePageErase, FOURWAY.DeviceWrite];
    expect(fc.fourWayCmds.every((c) => allowed.includes(c))).toBe(true);
  });

  it('puts the old settings back when the ESC does not keep the new ones', async () => {
    const { planEscWrite } = await import('../src/core/esc');
    const fc = new FakeFc({ escWriteFails: 1 });
    const mgr = new ConnectionManager({ listPorts: async () => fc.listPorts(), openPort: async () => fc.transport(), sleep: async () => fc.tick(), now: () => new Date(), saveBackup: async (n) => n, profileSettings: PROFILE_SETTINGS });
    await mgr.connect('esc');
    const [e] = await mgr.readEscs();
    const before = fc.escEeprom[0].slice();
    const [r] = await mgr.writeEscs([planEscWrite(e.info!, { COMMUTATION_TIMING: 2 })]);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/old ones were put back/);
    expect(fc.escEeprom[0]).toEqual(before);
  });

  it('refuses when the ESC changed since it was read', async () => {
    const { planEscWrite } = await import('../src/core/esc');
    const { fc, mgr } = setup();
    await mgr.connect('esc');
    const [e] = await mgr.readEscs();
    fc.escEeprom[0][0x1b] = 99;
    const [r] = await mgr.writeEscs([planEscWrite(e.info!, { COMMUTATION_TIMING: 2 })]);
    expect(r.error).toMatch(/Read again/);
    expect(fc.escEeprom[0][0x15]).toBe(4);
  });
});

describe('flashing ESC firmware', () => {
  const newImage = (layout = '#J_H_70#') => {
    const img = new Uint8Array(8192).fill(0xff);
    for (let i = 0; i < 0x1a00; i++) img[i] = (i * 7 + 3) & 0xff;
    const blk = Uint8Array.from(bluejayBlock());
    blk[1] = 21; blk[21] = 4; blk[0x80] = 0;
    for (let i = 0; i < 16; i++) blk[0x40 + i] = i < layout.length ? layout.charCodeAt(i) : 0x20;
    img.set(blk, 0x1a00);
    return img;
  };

  it('flashes one ESC and keeps its settings, direction and song', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('esc');
    fc.escEeprom[1][0x15] = 3; // Kyle's timing differs from the file's default
    const songBefore = fc.escEeprom[1].slice(0x70, 0xf0);
    const img = newImage();
    const r = await mgr.flashEsc(1, img);
    expect(Array.from(fc.escFlash[1].slice(0, 0x1a00))).toEqual(Array.from(img.slice(0, 0x1a00)));
    expect(fc.escEeprom[1][0x15]).toBe(3);
    expect(fc.escEeprom[1][0x0b]).toBe(2);
    expect(fc.escEeprom[1].slice(0x70, 0xf0)).toEqual(songBefore);
    expect(r.info!.firmware).toBe('Bluejay');
    expect(Array.from(fc.escFlash[0].slice(0, 4))).toEqual([0x5a, 0x5a, 0x5a, 0x5a]); // other ESCs untouched
  });

  it('refuses a file for another layout without writing', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('esc');
    const before = fc.escEeprom[0].slice();
    await expect(mgr.flashEsc(0, newImage('#A_H_70#'))).rejects.toThrow(/Nothing was written.*layout A_H_70/);
    expect(fc.escEeprom[0]).toEqual(before);
    expect(fc.fourWayCmds).not.toContain(FOURWAY.DevicePageErase);
  });
});

describe('ESC Configurator song list', () => {
  it('reads the list, flags songs that need fixing, and maps parts to ESCs', async () => {
    const { parseMelodyList, trackForEsc, builtinSongPresets } = await import('../src/core/esc');
    const list = parseMelodyList(
      JSON.stringify([
        { name: 'Bluejay Default', tracks: ['bluejay:b=570,o=4,d=32:4b,p,4e5,p,4b,p,4f#5,2p,4e5,2b5,8b5'] },
        { name: 'Four parts', tracks: ['a:b=120,o=5,d=8:c', 'b:b=120,o=5,d=8:e', 'c:b=120,o=5,d=8:g', 'd:b=120,o=5,d=8:c6'] },
        { name: 'Two parts', tracks: ['a:b=120,o=5,d=8:c', 'b:b=120,o=5,d=8:e'] },
        { name: 'Broken', tracks: ['x:b=120,o=5,d=8:c6c'] },
        { name: 'German h', tracks: ['h:b=120,o=5,d=16:h,c#,h4'] },
        { nope: true },
      ]),
    );
    expect(list).toHaveLength(5);
    expect(list[0].problem).toBeUndefined();
    expect(list.find((p) => p.name === 'German h')!.problem).toBeUndefined();
    expect(list.find((p) => p.name === 'Broken')!.problem).toMatch(/isn't a note/);
    expect([0, 1, 2, 3].map((i) => trackForEsc(list[1], i).split(':')[0])).toEqual(['a', 'b', 'c', 'd']);
    expect([0, 1, 2, 3].map((i) => trackForEsc(list[2], i).split(':')[0])).toEqual(['a', 'b', 'a', 'b']);
    expect(() => parseMelodyList('{}')).toThrow();
    expect(() => parseMelodyList('[]')).toThrow();
    expect(builtinSongPresets().every((p) => p.from === 'omniquad' && p.tracks.length === 1)).toBe(true);
  });
});
