/**
 * The local library: backups (diff all), blackbox logs and imports.
 * Pure helpers here; the main process does the file reading and writing.
 */

export type FileKind = 'backup' | 'log' | 'unknown';

/** Decide what an imported file is from its name and first bytes. */
export function classifyImport(name: string, head: string): FileKind {
  const lower = name.toLowerCase();
  if (/\.(bbl|bfl)$/.test(lower)) return 'log';
  if (head.startsWith('H Product:Blackbox') || head.includes('H Product:Blackbox flight data recorder')) return 'log';
  if (/\.(txt|diff|cli)$/.test(lower) || !/\.[a-z0-9]+$/.test(lower)) {
    if (/^\s*(#\s*(diff|version|Betaflight)|set\s+\S+\s*=|profile\s+\d|batch start)/m.test(head)) return 'backup';
  }
  return 'unknown';
}

export interface BackupInfo {
  name: string;
  /** Local time the backup was taken (from the file name, else file time). ISO. */
  at: string;
  size: number;
  /** True for backups the app made on connect, false for imported ones. */
  automatic: boolean;
}

/** diff_2026-11-29_1542.txt -> Date (local time) */
export function dateFromBackupName(name: string): Date | undefined {
  const m = name.match(/(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})/);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/** A file name that doesn't overwrite one already there: adds _2, _3 ... */
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const n = `${base}_${i}${ext}`;
    if (!taken.has(n)) return n;
  }
}

/** Only plain file names, never paths, may come from the renderer. */
export function safeFileName(name: string): boolean {
  return /^[\w .()-]+$/.test(name) && !name.includes('..');
}

export interface AttentionItem {
  level: 'info' | 'warn';
  text: string;
}

/** Things worth a look on the home screen. */
export function attentionItems(ctx: {
  now: Date;
  lastBackupAt?: Date;
  ownedParts: Array<{ brand: string; model: string; category: string; weightG?: number; verified: boolean }>;
  logsWaiting: number;
}): AttentionItem[] {
  const out: AttentionItem[] = [];
  if (!ctx.lastBackupAt) out.push({ level: 'warn', text: 'No backup yet. Connect once and the app saves one for you.' });
  else {
    const days = (ctx.now.getTime() - ctx.lastBackupAt.getTime()) / 86400000;
    if (days > 14) out.push({ level: 'info', text: `Last backup was ${Math.floor(days)} days ago. Connecting makes a fresh one.` });
  }
  const noWeight = ctx.ownedParts.filter((p) => p.weightG === undefined && p.category !== 'radio' && p.category !== 'hardware');
  if (noWeight.length) out.push({ level: 'info', text: `Weigh these to get your all-up weight and thrust-to-weight: ${noWeight.map((p) => `${p.brand} ${p.model}`).join(', ')}.` });
  if (ctx.logsWaiting) out.push({ level: 'info', text: `${ctx.logsWaiting} blackbox log${ctx.logsWaiting > 1 ? 's' : ''} imported. Log analysis arrives in phase 4.` });
  return out;
}
