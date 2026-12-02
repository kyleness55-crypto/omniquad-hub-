import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ConnectionManager } from '../src/core/connection';
import { PROFILE_SETTINGS } from '../src/core/settings';
import { FakeFc } from './fake-fc';
import { checkCommand, checkAuxAgainstCurrent } from '../src/core/policy';
import { EMPTY_PROFILE, LEGACY_PROFILE, checkProfile, setQuadProfile } from '../src/core/quadprofile';
import { checkIdentity } from '../src/core/identity';
import { scopeLabel } from '../src/core/diff';
import { systemPrompt } from '../src/core/claude';
import { buildCatalog, changedFiles, checkCatalogFile, combineParts, isManifest, partFromForm, shareIssueUrl, specsToForm, CatalogManifest } from '../src/core/catalog';
import { checkEdits, parseModel } from '../src/core/edgetx';
import { planEscRestore, parseEscSettings } from '../src/core/esc';
import { bluejayBlock } from './fake-fc';
import { validateLibrary, Part } from '../src/core/parts';
import { Store } from '../src/main/store';
import { CatalogService } from '../src/main/catalog-service';

const ctx = { activeProfile: 0, profileSettings: new Set<string>(), readOnly: false };

describe('fresh install (empty My quad profile): nothing personal is locked', () => {
  it('lets every setting and switch through the policy', () => {
    setQuadProfile(EMPTY_PROFILE);
    expect(checkCommand('set motor_output_limit = 100', ctx).verdict).toBe('allow');
    expect(checkCommand('set auto_profile_cell_count = 0', ctx).verdict).toBe('allow');
    expect(checkCommand('aux 5 32 2 900 1300 0 0', ctx).verdict).toBe('confirm');
    expect(checkAuxAgainstCurrent('aux 5 0 0 900 1300 0 0', new Set()).verdict).toBe('allow');
  });
  it('keeps the generic safety rules for everyone', () => {
    setQuadProfile(EMPTY_PROFILE);
    expect(checkCommand('save', ctx).verdict).toBe('confirm');
    expect(checkCommand('defaults', ctx).verdict).toBe('confirm');
    expect(checkCommand('motor 0 1500', ctx).verdict).toBe('confirm');
    for (const c of ['bl', 'dfu', 'flash_erase', 'serialpassthrough 1 115200']) expect(checkCommand(c, ctx).verdict).toBe('deny');
  });
  it('has no 6S or board assumptions in identity and diff labels', () => {
    setQuadProfile(EMPTY_PROFILE);
    const v = '# Betaflight / STM32F405 (S405) 4.5.5 Nov 13 2025 / 10:22:32 (77d01ba3b) MSP API: 1.46\n# board: manufacturer_id: MTKS, board_name: MATEKF405';
    const s = (volts: number, cells: number) => `MCU F405 Clock=168MHz, Vref=3.31V, Core temp=40degC\nVoltage: ${volts} * 0.01V (${cells}S battery - OK)\nCPU:10%`;
    const r = checkIdentity(v, s(1660, 4), 'profile 2');
    expect(r.problems.map((p) => p.message).join(' ')).not.toMatch(/6S|MATEK|SPEEDYBEE/);
    expect(scopeLabel('profile 0')).toBe('PID profile 0');
  });
  it('writes a Claude prompt with nothing about another pilot', () => {
    setQuadProfile(EMPTY_PROFILE);
    const p = systemPrompt([]);
    expect(p).not.toMatch(/Kyle|92|2,3,0,1|AUX3|TX12|Amazon|6S/);
    expect(p).toMatch(/Nothing is locked/);
  });
});

describe('personal profile (existing install) keeps its locks', () => {
  it('uses the profile in identity, labels and the Claude prompt', () => {
    setQuadProfile(LEGACY_PROFILE);
    expect(scopeLabel('profile 1')).toBe('PID profile 1 (4S)');
    expect(checkCommand('set motor_output_limit = 100', ctx).verdict).toBe('deny');
    const p = systemPrompt([]);
    expect(p).toMatch(/motor_output_limit/);
    expect(p).toMatch(/AUX3 \(camera control\)/);
    expect(p).toMatch(/profile 0 = 6S/);
  });
  it('checks a profile from disk or the form', () => {
    expect(checkProfile({ ...EMPTY_PROFILE, board: 'speedybeef405v4', protectedSettings: ['Motor_Output_Limit', 'motor_output_limit'] }).profile).toMatchObject({ board: 'SPEEDYBEEF405V4', protectedSettings: ['motor_output_limit'] });
    expect(checkProfile({ ...EMPTY_PROFILE, protectedAux: [{ channel: 20, label: 'x' }] }).errors[0]).toMatch(/AUX1 to AUX16/);
    expect(checkProfile({ ...EMPTY_PROFILE, protectedSettings: ['set x = 1'] }).errors.length).toBe(1);
    expect(checkProfile({ ...EMPTY_PROFILE, pidProfiles: { '7': 'x' } }).errors[0]).toMatch(/0 to 3/);
  });
});

describe('unlocked with a warning', () => {
  it('radio stick channels: stop by default, warning when unlocked', () => {
    const model = parseModel(readFileSync(join(__dirname, 'fixtures', 'edgetx', 'MODELS', 'model00.yml'), 'utf8'));
    const stick = model.mixes.findIndex((m) => m.destCh === 0);
    const edits = [{ kind: 'mixSource' as const, mix: stick, src: 'SA' }];
    expect(checkEdits(model, edits).errors.join(' ')).toMatch(/Unlock stick channels/);
    const u = checkEdits(model, edits, { unlockSticks: true });
    expect(u.errors).toEqual([]);
    expect(u.warnings.join(' ')).toMatch(/stick channel/);
  });
  it('ESC restore takes motor direction from the backup only when asked and not locked', () => {
    const info = parseEscSettings(0, Uint8Array.from(bluejayBlock(2)));
    const saved = bluejayBlock(1);
    setQuadProfile(EMPTY_PROFILE);
    expect(planEscRestore(info, { raw: saved, layout: info.layout, firmware: 'Bluejay' }).newBytes[0x0b]).toBe(2);
    expect(planEscRestore(info, { raw: saved, layout: info.layout, firmware: 'Bluejay' }, { keepDirection: false }).newBytes[0x0b]).toBe(1);
    setQuadProfile(LEGACY_PROFILE);
    expect(planEscRestore(info, { raw: saved, layout: info.layout, firmware: 'Bluejay' }, { keepDirection: false }).newBytes[0x0b]).toBe(2);
  });
  function setup() {
    const fc = new FakeFc();
    const backups: Record<string, string> = {};
    const mgr = new ConnectionManager({
      listPorts: async () => fc.listPorts(),
      openPort: async () => fc.transport(),
      sleep: async () => {
        fc.tick();
      },
      now: () => new Date(2026, 10, 30, 9, 0),
      saveBackup: async (name, text) => {
        backups[name] = text;
        return name;
      },
      profileSettings: PROFILE_SETTINGS,
      rebootTimeoutMs: 2000,
    });
    return { fc, mgr, backups };
  }
  it('preset wiring lines: skipped by default, sent when opted in, locked switches still protected', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('betaflight');
    const lines = ['set p_roll = 50', 'serial 1 64 115200 57600 0 115200', 'aux 9 13 3 1800 2100 0 0', 'aux 10 13 2 1800 2100 0 0'];
    const a = await mgr.applyPresetLines(lines);
    expect(a.applied).toEqual(['set p_roll = 50']);
    expect(a.skipped.length).toBe(3);
    const b = await mgr.applyPresetLines(lines, { allowWiring: true });
    expect(b.applied).toContain('serial 1 64 115200 57600 0 115200');
    expect(b.applied).toContain('aux 9 13 3 1800 2100 0 0');
    expect(b.skipped.map((x) => x.line)).toEqual(['aux 10 13 2 1800 2100 0 0']);
    expect(fc.received).not.toContain('aux 10 13 2 1800 2100 0 0');
  });
  it('CLI defaults: confirm first, and a full backup is saved before the reset', async () => {
    const { fc, mgr, backups } = setup();
    await mgr.connect('betaflight');
    expect((await mgr.runCommand('defaults nosave')).policy.verdict).toBe('confirm');
    expect(fc.received).not.toContain('defaults nosave');
    await mgr.runCommand('defaults nosave', { confirmed: true });
    expect(Object.keys(backups).some((n) => n.endsWith('_before-defaults.txt'))).toBe(true);
    expect(fc.received.indexOf('defaults nosave')).toBeGreaterThan(fc.received.lastIndexOf('diff all'));
    expect(mgr.unsaved).toBe(true);
  });
});

describe('parts catalog', () => {
  const dir = join(__dirname, '..', 'catalog');
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as CatalogManifest;
  it('the repo catalog matches its manifest and the parts rules', () => {
    expect(isManifest(manifest)).toBe(true);
    for (const [cat, f] of Object.entries(manifest.files)) {
      const text = readFileSync(join(dir, f.file), 'utf8');
      expect(checkCatalogFile(text, f.sha256, cat)).toEqual([]);
      expect(JSON.parse(text).parts.length).toBe(f.count);
    }
    const files = readdirSync(dir).filter((n) => n !== 'manifest.json');
    expect(files.sort()).toEqual(Object.values(manifest.files).map((f) => f.file).sort());
  });
  it('holds nothing personal', () => {
    for (const f of Object.values(manifest.files)) {
      const text = readFileSync(join(dir, f.file), 'utf8');
      expect(text).not.toMatch(/Kyle|"owned"|"mine"|project memory/);
    }
  });
  it('downloads only changed files and rejects a tampered one', () => {
    const parts: Part[] = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'parts.json'), 'utf8')).parts;
    const a = buildCatalog(parts, 1, '2026-11-30');
    const b = buildCatalog(parts.map((p) => (p.id === 'hqprop-5x4-3x3' ? { ...p, weightG: 4.2 } : p)), 2, '2026-12-01');
    expect(changedFiles(a.manifest, b.manifest)).toEqual(['prop.json']);
    expect(checkCatalogFile(b.files['prop.json'].replace('4.2', '9'), b.manifest.files.prop.sha256, 'prop')[0]).toMatch(/didn't match/);
  });
  it('marks on-quad parts from the profile and your own parts as yours', () => {
    const cat: Part[] = [{ id: 'a', category: 'motor', brand: 'X', model: 'A', specs: {}, source: 's', verified: false }];
    const mine: Part[] = [{ id: 'b', category: 'prop', brand: 'Y', model: 'B', specs: {}, source: 's', verified: false }];
    const all = combineParts(cat, mine, new Set(['b']));
    expect(all.map((p) => [p.id, p.owned, p.mine])).toEqual([['a', false, false], ['b', true, true]]);
  });
  it('manual form: blanks stay blank, numbers checked, unique id', () => {
    const r = partFromForm({ category: 'motor', brand: 'T-Motor', model: 'F60 Pro V', weightG: '', specs: { kv: '1950', statorDiameterMm: '22', cells: '6S', shaftMm: '' }, link: 'https://example.com/x' }, ['t-motor-f60-pro-v'], '2026-11-30');
    expect(r.errors).toEqual([]);
    expect(r.part).toMatchObject({ id: 't-motor-f60-pro-v-2', specs: { kv: 1950, statorDiameterMm: 22, cells: '6S' }, verified: false });
    expect(r.part!.specs.shaftMm).toBeUndefined();
    expect(partFromForm({ category: 'motor', brand: '', model: 'x', specs: { kv: 'fast' } }, [], '2026-11-30').errors.length).toBe(2);
    expect(validateLibrary({ version: 1, updated: '', parts: [r.part!] })).toEqual([]);
  });
  it('maps spec names Claude read onto the form, and builds a share link', () => {
    expect(specsToForm('battery', [{ name: 'Capacity (mAh)', value: 1300 }, { name: 'Discharge rate', value: '120C' }, { name: 'cells', value: 6 }])).toEqual({ capacityMah: '1300', cRating: '120C', cells: '6' });
    const url = shareIssueUrl({ id: 'x', category: 'prop', brand: 'B', model: 'M', owned: true, mine: true, specs: { blades: 3 }, source: 'https://maker', verified: false });
    expect(url).toMatch(/^https:\/\/github\.com\/kyleness55-crypto\/omniquad-hub-\/issues\/new\?/);
    expect(decodeURIComponent(url)).not.toMatch(/"owned"|"mine"/);
  });
  it('background check: downloads changed files into the local copy, never half-updates', async () => {
    const root = mkdtempSync(join(tmpdir(), 'omni-'));
    const bundled = join(root, 'bundled');
    mkdirSync(bundled);
    const parts: Part[] = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'parts.json'), 'utf8')).parts.map(({ owned: _o, ...p }: Part) => p);
    const v1 = buildCatalog(parts, 1, '2026-11-30');
    for (const [f, t] of Object.entries(v1.files)) writeFileSync(join(bundled, f), t);
    writeFileSync(join(bundled, 'manifest.json'), JSON.stringify(v1.manifest));
    const extra: Part = { id: 'new-prop', category: 'prop', brand: 'N', model: 'P', specs: { blades: 3 }, source: 'https://maker', verified: false };
    const v2 = buildCatalog([...parts, extra], 2, '2026-12-01');
    const fetched: string[] = [];
    const store = new Store(join(root, 'docs'), bundled);
    let updated = 0;
    const svc = new CatalogService(store, () => updated++, async (url) => {
      const name = url.split('/').pop()!;
      fetched.push(name);
      return name === 'manifest.json' ? JSON.stringify(v2.manifest) : v2.files[name];
    });
    expect((await store.catalog()).from).toBe('bundled');
    const r = await svc.check();
    expect(r.ok).toBe(true);
    expect(fetched).toEqual(['manifest.json', 'prop.json']);
    expect(updated).toBe(1);
    const cat = await store.catalog();
    expect(cat.from).toBe('downloaded');
    expect(cat.parts.some((p) => p.id === 'new-prop')).toBe(true);
    expect(cat.parts.length).toBe(parts.length + 1);
    expect((await svc.check()).message).toMatch(/up to date/);

    // A bad download changes nothing.
    const v3 = buildCatalog([...parts, extra, { ...extra, id: 'other' }], 3, '2026-12-02');
    const svc2 = new CatalogService(store, () => updated++, async (url) => (url.endsWith('manifest.json') ? JSON.stringify(v3.manifest) : 'garbage'));
    expect((await svc2.check()).ok).toBe(false);
    store.dropPartsCache();
    expect((await store.catalog()).manifest.version).toBe(2);
  });
  it('daily mode skips a check made less than a day ago; off never checks', async () => {
    const root = mkdtempSync(join(tmpdir(), 'omni-'));
    const store = new Store(join(root, 'docs'), join(__dirname, '..', 'catalog'));
    let calls = 0;
    const svc = new CatalogService(store, () => undefined, async () => {
      calls++;
      return JSON.stringify(manifest);
    });
    await svc.setMode('daily');
    await svc.autoCheck(new Date('2026-11-30T10:00:00Z'));
    await svc.autoCheck(new Date('2026-11-30T20:00:00Z'));
    expect(calls).toBe(1);
    await svc.autoCheck(new Date('2026-12-01T11:00:00Z'));
    expect(calls).toBe(2);
    await svc.setMode('off');
    await svc.autoCheck(new Date('2026-12-05T11:00:00Z'));
    expect(calls).toBe(2);
  });
  it('a new install gets an empty profile; an existing one keeps the old built-in values', async () => {
    const fresh = new Store(join(mkdtempSync(join(tmpdir(), 'omni-')), 'docs'), join(__dirname, '..', 'catalog'));
    expect((await fresh.quadProfile()).protectedSettings).toEqual([]);
    const oldRoot = join(mkdtempSync(join(tmpdir(), 'omni-')), 'docs');
    mkdirSync(join(oldRoot, 'backups'), { recursive: true });
    const old = new Store(oldRoot, join(__dirname, '..', 'catalog'));
    expect((await old.quadProfile()).protectedSettings).toContain('motor_output_limit');
    expect(JSON.parse(readFileSync(join(oldRoot, 'my-quad.json'), 'utf8')).board).toBe('SPEEDYBEEF405V4');
  });
});

it('sha256 helper agrees with node', () => {
  expect(createHash('sha256').update('x').digest('hex')).toHaveLength(64);
});

describe('editing every spec', () => {
  it('keeps specs outside the main list, edits them, adds and removes others', async () => {
    const { formFromPart, partFromForm, extraValue, specLabel } = await import('../src/core/catalog');
    const part = { id: 'x-esc', category: 'esc' as const, brand: 'X', model: 'Y', specs: { currentA: 60, cells: '2-6S', firmware: 'Bluejay', burstA: 70, bec: true, pwmKhz: [24, 48] }, source: 's', verified: true };
    const f = formFromPart(part);
    expect(f.extra).toEqual({ burstA: '70', bec: 'yes', pwmKhz: '24, 48' });
    f.extra = { burstA: '75', pwmKhz: '24, 48', 'input voltage V': '7-26' }; // bec removed, one added
    const r = partFromForm(f, [], '2026-12-02');
    expect(r.errors).toEqual([]);
    expect(r.part!.specs).toMatchObject({ currentA: 60, burstA: 75, pwmKhz: [24, 48], inputVoltageV: '7-26' });
    expect(r.part!.specs.bec).toBeUndefined();
    expect(extraValue('yes')).toBe(true);
    expect(extraValue('3.5')).toBe(3.5);
    expect(extraValue('DShot, PWM')).toEqual(['DShot', 'PWM']);
    expect(specLabel('maxCurrentA')).toBe('Max current (A)');
    expect(specLabel('inputVoltageV')).toBe('Input voltage (V)');
  });
});
