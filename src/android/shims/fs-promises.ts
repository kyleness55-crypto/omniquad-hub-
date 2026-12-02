/** node:fs/promises on top of the app's own file store (see vfs.ts). */
import { Buffer } from 'buffer';
import * as v from './vfs';

type Enc = BufferEncoding | { encoding?: BufferEncoding | null; flag?: string } | null | undefined;
const encOf = (o: Enc) => (typeof o === 'string' ? o : o?.encoding ?? undefined);
const toBytes = (d: unknown, enc?: string): Uint8Array =>
  typeof d === 'string' ? Buffer.from(d, (enc as BufferEncoding) ?? 'utf8') : d instanceof Uint8Array ? d : Buffer.from(String(d));

const later = <T>(fn: () => T): Promise<T> => new Promise((res, rej) => { try { res(fn()); } catch (e) { rej(e); } });

export function readFile(p: string, o?: Enc): Promise<any> {
  return later(() => {
    const b = Buffer.from(v.getFile(p));
    const e = encOf(o);
    return e ? b.toString(e) : b;
  });
}
export function writeFile(p: string, d: unknown, o?: Enc): Promise<void> {
  return later(() => v.putFile(p, toBytes(d, encOf(o))));
}
export function appendFile(p: string, d: unknown, o?: Enc): Promise<void> {
  return later(() => v.putFile(p, toBytes(d, encOf(o)), true));
}
export function mkdir(p: string, o?: { recursive?: boolean }): Promise<undefined> {
  return later(() => { v.makeDir(p, !!o?.recursive); return undefined; });
}
export function readdir(p: string, o?: { withFileTypes?: boolean }): Promise<any[]> {
  return later(() => {
    const l = v.list(p);
    return o?.withFileTypes ? l.map((x) => ({ name: x.name, isDirectory: () => x.dir, isFile: () => !x.dir })) : l.map((x) => x.name);
  });
}
export function statSync(p: string) {
  const i = v.info(p);
  return { size: i.size, mtimeMs: i.mtime, mtime: new Date(i.mtime), birthtime: new Date(i.mtime), ctime: new Date(i.mtime), isDirectory: () => i.dir, isFile: () => !i.dir };
}
export function stat(p: string) {
  return later(() => statSync(p));
}
export const lstat = stat;
export function rm(p: string, o?: { recursive?: boolean; force?: boolean }): Promise<void> {
  return later(() => v.remove(p, !!o?.recursive, !!o?.force));
}
export function unlink(p: string): Promise<void> {
  return later(() => v.remove(p, false, false));
}
export function rename(a: string, b: string): Promise<void> {
  return later(() => v.move(a, b));
}
export function copyFile(a: string, b: string): Promise<void> {
  return later(() => v.copy(a, b, false));
}
export function cp(a: string, b: string, o?: { recursive?: boolean }): Promise<void> {
  return later(() => v.copy(a, b, !!o?.recursive));
}
export function access(p: string): Promise<void> {
  return later(() => { v.info(p); });
}
export function open(p: string, _flags = 'r') {
  return later(() => {
    const data = v.getFile(p);
    return {
      read(buf: Uint8Array, off: number, len: number, pos: number | null) {
        const start = pos ?? 0;
        const chunk = data.subarray(start, Math.min(data.length, start + len));
        buf.set(chunk, off);
        return Promise.resolve({ bytesRead: chunk.length, buffer: buf });
      },
      close: () => Promise.resolve(),
    };
  });
}
export default { readFile, writeFile, appendFile, mkdir, readdir, stat, lstat, rm, unlink, rename, copyFile, cp, access, open };
