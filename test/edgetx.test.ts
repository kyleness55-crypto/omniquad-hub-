import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyModelEdits, channelPositions, checkEdits, crossCheck, parseModel, parseRadio, parseYaml, remapNotes, sourceLabel } from '../src/core/edgetx';
import { MODE_NAMES } from '../src/core/portsmodes';

const dir = join(__dirname, 'fixtures', 'edgetx');
const radioText = readFileSync(join(dir, 'RADIO', 'radio.yml'), 'utf8');
const modelText = readFileSync(join(dir, 'MODELS', 'model00.yml'), 'utf8');
// Kyle's layout: ARM AUX1, VTX pit mode AUX2 low, camera AUX3, angle/horizon AUX4.
const aux = [
  { modeId: 0, channel: 0, start: 1700, end: 2100 },
  { modeId: 39, channel: 1, start: 900, end: 1100 },
  { modeId: 32, channel: 2, start: 1700, end: 2100 },
  { modeId: 1, channel: 3, start: 900, end: 1300 },
  { modeId: 2, channel: 3, start: 1300, end: 1700 },
];
const vtx = [
  { auxChannel: 1, start: 900, end: 1300, power: 1 },
  { auxChannel: 1, start: 1300, end: 1700, power: 2 },
  { auxChannel: 1, start: 1700, end: 2100, power: 3 },
];

describe('EdgeTX files', () => {
  it('reads the radio and its switches', () => {
    const r = parseRadio(radioText);
    expect(r.boardName).toBe('RadioMaster TX12');
    expect(r.semver).toBe('2.10.5');
    expect(r.currentModel).toBe('model00.yml');
    expect(r.switches.map((s) => `${s.id}:${s.kind}`)).toEqual(['SA:2pos', 'SB:3pos', 'SC:3pos', 'SD:2pos', 'SE:momentary', 'SF:momentary']);
  });

  it('reads a model', () => {
    const m = parseModel(modelText);
    expect(m.name).toBe('Freestyle');
    expect(m.mixes).toHaveLength(8);
    expect(m.mixes[4]).toMatchObject({ destCh: 4, srcRaw: 'SA', weight: 100 });
    expect(m.inputs.map((i) => i.srcRaw)).toEqual(['Ail', 'Ele', 'Thr', 'Rud']);
    expect(m.timers[0]).toMatchObject({ start: 210, swtch: 'SA1' });
    expect(m.modules[1].type).toBe('TYPE_CROSSFIRE');
    expect(sourceLabel('I2', m)).toBe('Input Thr (throttle stick)');
  });

  it('handles "-" on its own line too', () => {
    const y = parseYaml('mixData:\n   -\n      destCh: 4\n      srcRaw: SB\n   -\n      destCh: 5\n      srcRaw: SC\n');
    expect(y.children[0].children.map((c) => c.children.map((k) => k.value).join(','))).toEqual(['4,SB', '5,SC']);
  });

  it('works out switch positions in µs', () => {
    const r = parseRadio(radioText);
    const m = parseModel(modelText);
    expect(channelPositions(m, 5, r)?.map((p) => p.us)).toEqual([988, 1500, 2012]);
    expect(channelPositions(m, 6, r)?.map((p) => p.label)).toEqual(['SE released', 'SE pressed']);
  });

  it('edits only the lines that change', () => {
    const m = parseModel(modelText);
    const out = applyModelEdits(modelText, [
      { kind: 'mixSource', mix: 6, src: 'SD' },
      { kind: 'inputExpo', input: 0, expo: 20 },
      { kind: 'timerStart', timer: 0, seconds: 180 },
      { kind: 'modelName', name: 'Nblade' },
    ]);
    const a = modelText.split('\n');
    const b = out.split('\n');
    expect(b.length).toBe(a.length);
    expect(a.filter((l, i) => l !== b[i])).toHaveLength(4);
    const m2 = parseModel(out);
    expect(m2.mixes[6].srcRaw).toBe('SD');
    expect(m2.inputs[0].expo).toBe(20);
    expect(m2.timers[0].start).toBe(180);
    expect(m2.name).toBe('Nblade');
    expect(m2.mixes.length).toBe(m.mixes.length);
  });

  it('adds and removes mixes in channel order', () => {
    const out = applyModelEdits(modelText, [{ kind: 'removeMix', mix: 6 }, { kind: 'addMix', ch: 8, src: 'SF' }, { kind: 'addMix', ch: 6, src: 'SD' }]);
    const m = parseModel(out);
    expect(m.mixes.map((x) => `${x.destCh}:${x.srcRaw}`)).toEqual(['0:I0', '1:I1', '2:I2', '3:I3', '4:SA', '5:SB', '6:SD', '7:SC', '8:SF']);
    expect(m.mixes[8]).toMatchObject({ weight: 100, swtch: 'NONE', mltpx: 'ADD' });
  });

  it('refuses stick channels and bad values', () => {
    const m = parseModel(modelText);
    expect(checkEdits(m, [{ kind: 'mixSource', mix: 2, src: 'SA' }]).errors[0]).toMatch(/stick channel/);
    expect(checkEdits(m, [{ kind: 'removeMix', mix: 0 }]).errors).toHaveLength(1);
    expect(checkEdits(m, [{ kind: 'mixSource', mix: 4, src: 'rm -rf' }]).errors).toHaveLength(1);
    expect(checkEdits(m, [{ kind: 'inputExpo', input: 0, expo: 30 }]).warnings[0]).toMatch(/stacks/);
    expect(checkEdits(m, [{ kind: 'mixSource', mix: 6, src: 'SD' }]).errors).toHaveLength(0);
  });

  it('cross-checks with Betaflight modes', () => {
    const r = parseRadio(radioText);
    const m = parseModel(modelText);
    const c = crossCheck(m, r, aux, vtx, MODE_NAMES);
    const arm = c.rows.find((x) => x.ch === 4)!;
    expect(arm.positions?.map((p) => p.active.join('+'))).toEqual(['', 'ARM']);
    const vt = c.rows.find((x) => x.ch === 5)!;
    expect(vt.positions?.map((p) => p.active.join('+'))).toEqual(['VTX PIT MODE+VTX power 1', 'VTX power 2', 'VTX power 3']);
    expect(c.problems.some((p) => p.level === 'stop')).toBe(false);
    expect(c.problems.map((p) => p.text).join()).not.toMatch(/every switch position/);

    // Remap ARM to the push button: warned. Remove AUX4's mix: flagged, and 1500 turns HORIZON on.
    const bad = parseModel(applyModelEdits(modelText, [{ kind: 'mixSource', mix: 4, src: 'SE' }, { kind: 'removeMix', mix: 7 }]));
    const c2 = crossCheck(bad, r, aux, vtx, MODE_NAMES);
    expect(c2.problems.map((p) => p.text).join('\n')).toMatch(/push button/);
    expect(c2.problems.map((p) => p.text).join('\n')).toMatch(/HORIZON would be ON all the time/);
    expect(remapNotes(c, c2)[0]).toMatch(/AUX1 \(CH5\) was Switch SA/);
  });
});
