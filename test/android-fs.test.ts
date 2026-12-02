import { describe, expect, it } from 'vitest';
import * as fs from '../src/android/shims/fs-promises';
import { existsSync } from '../src/android/shims/fs';

describe('Android file store', () => {
  it('reads, writes, lists and removes like node:fs', async () => {
    await fs.mkdir('/Documents/OmniQuad Hub/backups', { recursive: true });
    await fs.writeFile('/Documents/OmniQuad Hub/backups/a.txt', 'set x = 1\n', 'utf8');
    await fs.appendFile('/Documents/OmniQuad Hub/backups/a.txt', 'save\n');
    expect(await fs.readFile('/Documents/OmniQuad Hub/backups/a.txt', 'utf8')).toBe('set x = 1\nsave\n');
    expect((await fs.readFile('/Documents/OmniQuad Hub/backups/a.txt')).length).toBe(15);
    expect(await fs.readdir('/Documents/OmniQuad Hub')).toEqual(['backups']);
    expect((await fs.stat('/Documents/OmniQuad Hub/backups/a.txt')).size).toBe(15);
    expect(existsSync('/Documents/OmniQuad Hub/backups/a.txt')).toBe(true);
    await fs.cp('/Documents/OmniQuad Hub/backups', '/Documents/copy', { recursive: true });
    expect(await fs.readFile('/Documents/copy/a.txt', 'utf8')).toContain('save');
    await fs.rename('/Documents/copy/a.txt', '/Documents/copy/b.txt');
    expect(await fs.readdir('/Documents/copy')).toEqual(['b.txt']);
    const fh = await fs.open('/Documents/copy/b.txt');
    const buf = new Uint8Array(4);
    expect((await fh.read(buf, 0, 4, 0)).bytesRead).toBe(4);
    await fs.rm('/Documents/copy', { recursive: true, force: true });
    expect(existsSync('/Documents/copy')).toBe(false);
    await expect(fs.readFile('/nope.txt', 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(fs.writeFile('/missing/dir/x.txt', 'x')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

import { newer } from '../src/android/shims/electron-updater';
describe('Android update check', () => {
  it('compares versions by number', () => {
    expect(newer('0.25.0', '0.24.0')).toBe(true);
    expect(newer('v0.24.10', '0.24.9')).toBe(true);
    expect(newer('0.24.0', '0.24.0')).toBe(false);
    expect(newer('0.23.9', '0.24.0')).toBe(false);
  });
});
