/**
 * A small file system for the Android app. Electron's main-process code reads and writes files
 * under "Documents/OmniQuad Hub"; on the phone those files live here instead: kept in memory
 * (so existsSync works) and saved to the WebView's IndexedDB, which Android keeps with the app.
 */
type Node = { kind: 'file'; data: Uint8Array; mtime: number } | { kind: 'dir'; mtime: number };

const nodes = new Map<string, Node>([['/', { kind: 'dir', mtime: Date.now() }]]);
const DB = 'omniquad-files';
const STORE = 'files';
let db: IDBDatabase | undefined;

export function norm(p: string): string {
  const parts: string[] = [];
  for (const seg of String(p).replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return '/' + parts.join('/');
}
const parent = (p: string) => (p === '/' ? '/' : norm(p.slice(0, p.lastIndexOf('/')) || '/'));

function err(code: string, p: string, msg: string): Error {
  const e = new Error(`${code}: ${msg}, '${p}'`) as Error & { code: string; path: string };
  e.code = code;
  e.path = p;
  return e;
}

// ---- persistence ----
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
let queue = Promise.resolve();
function persist(p: string, n: Node | undefined) {
  if (!db) return;
  const d = db;
  queue = queue.then(async () => {
    const tx = d.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    if (n) st.put(n, p); else st.delete(p);
    await new Promise<void>((res) => { tx.oncomplete = () => res(); tx.onerror = () => res(); tx.onabort = () => res(); });
  });
}

/** Load everything saved earlier. Call once before the app code runs. */
export async function loadVfs(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  db = await req(open);
  const st = db.transaction(STORE, 'readonly').objectStore(STORE);
  const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
  keys.forEach((k, i) => nodes.set(String(k), vals[i] as Node));
}

/** Put a file in place without saving it (bundled read-only files such as the parts catalog). */
export function seedFile(p: string, data: Uint8Array) {
  const n = norm(p);
  mkdirp(parent(n), false);
  nodes.set(n, { kind: 'file', data, mtime: Date.now() });
}

// ---- tree operations ----
function mkdirp(p: string, save = true) {
  const n = norm(p);
  if (nodes.get(n)?.kind === 'dir') return;
  if (n !== '/') mkdirp(parent(n), save);
  const node: Node = { kind: 'dir', mtime: Date.now() };
  nodes.set(n, node);
  if (save) persist(n, node);
}

export function exists(p: string): boolean {
  return nodes.has(norm(p));
}

export function getFile(p: string): Uint8Array {
  const n = norm(p);
  const node = nodes.get(n);
  if (!node) throw err('ENOENT', n, 'no such file or directory');
  if (node.kind === 'dir') throw err('EISDIR', n, 'illegal operation on a directory');
  return node.data;
}

export function putFile(p: string, data: Uint8Array, append = false) {
  const n = norm(p);
  const dir = nodes.get(parent(n));
  if (!dir) throw err('ENOENT', n, 'no such file or directory');
  if (dir.kind !== 'dir') throw err('ENOTDIR', n, 'not a directory');
  const old = nodes.get(n);
  if (old?.kind === 'dir') throw err('EISDIR', n, 'illegal operation on a directory');
  let bytes = data;
  if (append && old?.kind === 'file') {
    bytes = new Uint8Array(old.data.length + data.length);
    bytes.set(old.data);
    bytes.set(data, old.data.length);
  }
  const node: Node = { kind: 'file', data: bytes.slice(), mtime: Date.now() };
  nodes.set(n, node);
  persist(n, node);
}

export function makeDir(p: string, recursive: boolean) {
  const n = norm(p);
  if (nodes.has(n)) {
    if (recursive && nodes.get(n)!.kind === 'dir') return;
    throw err('EEXIST', n, 'file already exists');
  }
  if (!recursive && !nodes.has(parent(n))) throw err('ENOENT', n, 'no such file or directory');
  mkdirp(n);
}

export function list(p: string): Array<{ name: string; dir: boolean }> {
  const n = norm(p);
  const node = nodes.get(n);
  if (!node) throw err('ENOENT', n, 'no such file or directory');
  if (node.kind !== 'dir') throw err('ENOTDIR', n, 'not a directory');
  const pre = n === '/' ? '/' : n + '/';
  const out: Array<{ name: string; dir: boolean }> = [];
  for (const [k, v] of nodes) {
    if (k.startsWith(pre) && k.length > pre.length && !k.slice(pre.length).includes('/')) out.push({ name: k.slice(pre.length), dir: v.kind === 'dir' });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}

export function info(p: string): { dir: boolean; size: number; mtime: number } {
  const n = norm(p);
  const node = nodes.get(n);
  if (!node) throw err('ENOENT', n, 'no such file or directory');
  return { dir: node.kind === 'dir', size: node.kind === 'file' ? node.data.length : 0, mtime: node.mtime };
}

export function remove(p: string, recursive: boolean, force: boolean) {
  const n = norm(p);
  const node = nodes.get(n);
  if (!node) { if (force) return; throw err('ENOENT', n, 'no such file or directory'); }
  if (node.kind === 'dir') {
    const kids = list(n);
    if (kids.length && !recursive) throw err('ENOTEMPTY', n, 'directory not empty');
    for (const k of kids) remove(`${n}/${k.name}`, true, true);
  }
  nodes.delete(n);
  persist(n, undefined);
}

export function copy(src: string, dest: string, recursive: boolean) {
  const s = norm(src);
  const node = nodes.get(s);
  if (!node) throw err('ENOENT', s, 'no such file or directory');
  if (node.kind === 'file') return putFile(dest, node.data);
  if (!recursive) throw err('EISDIR', s, 'illegal operation on a directory');
  makeDir(dest, true);
  for (const k of list(s)) copy(`${s}/${k.name}`, `${norm(dest)}/${k.name}`, true);
}

export function move(src: string, dest: string) {
  copy(src, dest, true);
  remove(src, true, false);
}
