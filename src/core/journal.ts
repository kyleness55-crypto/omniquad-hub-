/**
 * Journal: an automatic note of every connect, backup, change and save, plus the user's own notes.
 * Stored as one JSON object per line (journal.jsonl) so a damaged line never loses the rest.
 */

export type JournalKind = 'connect' | 'disconnect' | 'backup' | 'change' | 'save' | 'esc' | 'import' | 'note' | 'problem' | 'log';

export interface JournalEntry {
  /** ISO time */
  at: string;
  kind: JournalKind;
  text: string;
  /** Optional file this entry points at (a backup or log). */
  file?: string;
}

const KINDS: JournalKind[] = ['connect', 'disconnect', 'backup', 'change', 'save', 'esc', 'import', 'note', 'problem', 'log'];

export function serializeEntry(e: JournalEntry): string {
  return JSON.stringify(e) + '\n';
}

/** Reads journal.jsonl, skipping damaged lines. Newest first. */
export function parseJournal(text: string): JournalEntry[] {
  const out: JournalEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (e && typeof e.at === 'string' && typeof e.text === 'string' && KINDS.includes(e.kind)) out.push(e);
    } catch {
      /* skip damaged line */
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** A journal note from a CLI command the user ran, or undefined if it's not worth noting (read-only). */
export function noteForCommand(line: string, activeProfile?: number): JournalEntry['text'] | undefined {
  const l = line.trim();
  const set = l.match(/^set\s+(\S+)\s*=\s*(.*)$/);
  if (set) return `Changed ${set[1]} to ${set[2].trim()}${activeProfile !== undefined ? ` (profile ${activeProfile} active)` : ''}, not saved yet`;
  if (/^save\b/.test(l)) return 'Saved changes to the FC';
  if (/^(aux|feature|serial|map|rateprofile|profile)\b/.test(l)) return `Ran "${l}"`;
  return undefined;
}
