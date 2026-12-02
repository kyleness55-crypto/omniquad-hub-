/** node:fs (the few sync calls the app uses) on the app's own file store. */
import { Buffer } from 'buffer';
import * as v from './vfs';
import * as promises from './fs-promises';

export { promises };
export const existsSync = (p: string) => v.exists(p);
export const statSync = promises.statSync;
export const readFileSync = (p: string, enc?: BufferEncoding) => { const b = Buffer.from(v.getFile(p)); return enc ? b.toString(enc) : b; };
export const writeFileSync = (p: string, d: string | Uint8Array) => v.putFile(p, typeof d === 'string' ? Buffer.from(d) : d);
export const mkdirSync = (p: string, o?: { recursive?: boolean }) => v.makeDir(p, !!o?.recursive);
export default { existsSync, statSync, readFileSync, writeFileSync, mkdirSync, promises };
