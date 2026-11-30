import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parsePreset, presetLines, defaultChoices, checkPresetLines, ownPresetText, searchIndex } from '../src/core/presets';
import { PROFILE_SETTINGS } from '../src/core/settings';

const fx = (n: string) => readFileSync(new URL(`./fixtures/presets/${n}`, import.meta.url), 'utf8');
const ctx = { activeProfile: 0, profileSettings: PROFILE_SETTINGS, readOnly: false };

describe('presets', () => {
  const p = parsePreset(fx('gofilm20.txt'));
  it('reads the official format', () => {
    expect(p.title).toBe('Caddx BNF Gofilm 20');
    expect(p.firmware).toContain('4.5');
    expect(p.includes).toContain('presets/4.4/tune/defaults.txt');
    expect(p.warnings[0]).toMatch(/Bi-Directional DSHOT/);
    expect(p.options.length).toBeGreaterThan(1);
    expect(p.options[0].group).toMatch(/spice/i);
    expect(p.description.join(' ')).not.toMatch(/<img/);
  });
  it('builds lines with includes first and only chosen options', () => {
    const none = presetLines(p, new Set(), { 'presets/4.4/tune/defaults.txt': fx('tune_defaults.txt') });
    expect(none).toContain('set simplified_d_gain = 90');
    expect(none.indexOf('set simplified_d_gain = 90')).toBeGreaterThan(0);
    expect(none).not.toContain('set simplified_master_multiplier = 90');
    const withLow = presetLines(p, new Set([0]));
    expect(withLow).toContain('set simplified_master_multiplier = 90');
    expect(defaultChoices(p).size).toBe(p.options.filter((o) => o.checked).length);
  });
  it('refuses Kyle\'s locked settings like the CLI does', () => {
    const c = checkPresetLines(['set simplified_d_gain = 90', 'set motor_output_limit = 100', 'save'], ctx);
    expect(c[0].ok).toBe(true);
    expect(c[1].ok).toBe(false);
  });
  it('saves Kyle\'s own preset in the same format', () => {
    const t = ownPresetText('Kyle 6S', 'From LOG00007', ['set simplified_d_gain = 115', 'save']);
    const back = parsePreset(t);
    expect(back.title).toBe('Kyle 6S');
    expect(presetLines(back, new Set())).toEqual(['set simplified_d_gain = 115']);
  });
  it('searches the index', () => {
    const idx = [
      { fullPath: 'a', title: 'AOS 5 Tune', firmware_version: ['4.5'], category: 'TUNE', status: 'COMMUNITY', keywords: ['aos'], author: 'Chris Rosser', priority: 5 },
      { fullPath: 'b', title: 'Old', firmware_version: ['4.3'], category: 'TUNE', status: 'COMMUNITY', keywords: [], author: 'x' },
    ];
    expect(searchIndex(idx, 'rosser', 'TUNE', '4.5').map((x) => x.fullPath)).toEqual(['a']);
    expect(searchIndex(idx, '', '', '4.5')).toHaveLength(1);
  });
});
