import { describe, expect, it } from 'vitest';
import { parseDiff } from '../src/core/diff';
import { checkWiring, decodeImage, padChoices, pinoutFromConfig, quadSlug } from '../src/core/wiring';
import { settingValues } from '../src/core/tabs';

const DUMP = `# master
resource MOTOR 1 B06
resource MOTOR 2 B07
resource MOTOR 3 B08
resource MOTOR 4 B09
resource MOTOR 5 NONE
resource LED_STRIP 1 A08
resource BEEPER 1 C13
resource SERIAL_TX 1 A09
resource SERIAL_TX 2 A02
resource SERIAL_RX 2 A03
resource SERIAL_RX 3 B11
resource ADC_BATT 1 C00
resource ADC_CURR 1 C01
feature OSD
feature LED_STRIP
serial 20 1 115200 57600 0 115200
serial 0 2048 115200 57600 0 115200
serial 1 64 115200 57600 0 115200
serial 2 1024 115200 57600 0 115200
serial 3 0 115200 57600 0 115200
set serialrx_provider = CRSF
set current_meter = ADC
set motor_output_reordering = 2,3,0,1,4,5,6,7`;

describe('wiring pinout', () => {
  const entries = parseDiff(DUMP).entries;
  const rows = pinoutFromConfig(entries, ['OSD', 'LED_STRIP'], settingValues(entries));
  const find = (pad: string) => rows.find((r) => r.pad === pad);

  it('crosses receiver TX/RX on the Serial RX port', () => {
    expect(find('UART2 TX')?.to).toMatch(/Receiver \(CRSF \/ ELRS\) RX/);
    expect(find('UART2 RX')?.to).toMatch(/TX$/);
    expect(find('UART2 TX')?.pin).toBe('A02');
  });
  it('uses only TX for SmartAudio and only RX for ESC telemetry', () => {
    expect(find('UART1 TX')?.to).toMatch(/SmartAudio/);
    expect(find('UART1 RX')).toBeUndefined();
    expect(find('UART3 RX')?.to).toMatch(/ESC telemetry/);
    expect(rows.find((r) => r.board === 'esc' && r.pad === 'TLM')?.to).toMatch(/FC UART RX/);
  });
  it('skips USB and empty ports, lists motors, LED, buzzer, power', () => {
    expect(rows.some((r) => r.pad.startsWith('USB'))).toBe(false);
    expect(rows.some((r) => r.pad.startsWith('UART4'))).toBe(false);
    expect(rows.filter((r) => /^M\d$/.test(r.pad)).map((r) => r.pin)).toEqual(['B06', 'B07', 'B08', 'B09']);
    expect(find('M1')?.tip).toMatch(/remaps/);
    expect(find('LED')?.pin).toBe('A08');
    expect(find('BZ+ / BZ-')).toBeTruthy();
    expect(find('CURR')?.tip).toBeUndefined();
    expect(find('CAM / VIN')).toBeTruthy();
  });
  it('offers pinout pads first, then common ones', () => {
    const pads = padChoices(rows, 'fc');
    expect(pads[0]).toBe('UART1 TX');
    expect(pads).toContain('BZ+');
    expect(pads).toContain('5V');
    expect(new Set(pads).size).toBe(pads.length);
  });
  it('half duplex / SBUS receivers get one wire', () => {
    const e = parseDiff('serial 1 64 115200 57600 0 115200\nset serialrx_provider = SBUS').entries;
    const r = pinoutFromConfig(e, [], settingValues(e));
    expect(r.filter((x) => x.pad.startsWith('UART2'))).toHaveLength(1);
  });
});

describe('wiring data', () => {
  it('cleans labels and picture names', () => {
    const w = checkWiring({ fc: { image: '../evil.png', labels: [{ x: 2, y: -1, pad: ' 5V ', note: 'a\nb' }, { x: 0.5, y: 0.5, pad: '' }] }, esc: { image: 'esc.jpg' } });
    expect(w.fc.image).toBeUndefined();
    expect(w.fc.labels).toEqual([{ x: 1, y: 0, pad: '5V', note: 'a b' }]);
    expect(w.esc.image).toBe('esc.jpg');
  });
  it('decodes only png/jpg/webp data URLs', () => {
    expect(decodeImage('data:image/png;base64,iVBORw0KGgo=').ext).toBe('png');
    expect(decodeImage('data:image/gif;base64,R0lG').error).toMatch(/PNG/);
    expect(decodeImage('hello').error).toBeTruthy();
  });
  it('makes folder-safe quad names', () => {
    expect(quadSlug('My 5" Freestyle!')).toBe('my-5-freestyle');
    expect(quadSlug('../..')).toBe('quad');
  });
});

describe('saved quads and wiring on disk', () => {
  it('saves, switches back and forth, and keeps each quad\'s wiring', async () => {
    const { mkdtemp } = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const { Store } = await import('../src/main/store');
    const root = await mkdtemp(path.join(os.tmpdir(), 'oq-'));
    const st = new Store(root, path.join(root, 'nocat'));
    await st.saveQuadProfile({ ...(await st.quadProfile()), name: 'Five inch', protectedSettings: ['motor_output_limit'] });
    await st.setWiringImage('fc', 'data:image/png;base64,iVBORw0KGgo=');
    await st.saveWiring({ fc: { labels: [{ x: 0.1, y: 0.2, pad: '5V', note: 'RX power' }] } });
    st.mergeSnapshot({ diff: 'set a = 1' });
    await new Promise((r) => setTimeout(r, 1700));
    expect(await st.saveQuadAs('Five inch', new Date('2026-12-02T00:00:00Z'))).toBe('five-inch');

    // A second quad: different rules, no wiring.
    await st.saveQuadProfile({ ...(await st.quadProfile()), name: 'Whoop', protectedSettings: [] });
    await st.setWiringImage('fc', null);
    await st.saveWiring({ fc: { labels: [] } });
    await st.saveQuadAs('Whoop', new Date());
    expect((await st.savedQuads()).map((q) => q.name)).toEqual(['Five inch', 'Whoop']);

    const p = await st.loadSavedQuad('five-inch');
    expect(p.name).toBe('Five inch');
    expect(p.protectedSettings).toEqual(['motor_output_limit']);
    expect((await st.wiring()).fc.labels[0].pad).toBe('5V');
    expect(await st.wiringImage((await st.wiring()).fc.image)).toMatch(/^data:image\/png;base64,/);
    expect((await st.practiceSnapshot())?.diff).toBe('set a = 1');

    await st.loadSavedQuad('whoop');
    expect((await st.wiring()).fc.labels).toEqual([]);
    expect((await st.wiring()).fc.image).toBeUndefined();
    await st.deleteSavedQuad('whoop');
    expect((await st.savedQuads()).map((q) => q.slug)).toEqual(['five-inch']);
    await expect(st.deleteSavedQuad('../x')).rejects.toThrow();
  });
});
