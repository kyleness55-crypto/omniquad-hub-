/**
 * Bug report: one plain-text file with what's needed to understand a problem.
 * Never includes the Claude API key or anything from the key file.
 */
import { JournalEntry } from './journal';

export interface BugReportInput {
  at: Date;
  description: string;
  appVersion: string;
  platform: string;
  state: Record<string, unknown>;
  journal: JournalEntry[];
  errors: Array<{ at: string; where: string; message: string }>;
  latestBackup?: { name: string; text: string };
}

const KEY_LIKE = /sk-ant-[A-Za-z0-9_-]+/g;

export function bugReportFileName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `bug-report_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.txt`;
}

export function buildBugReport(i: BugReportInput): string {
  const lines: string[] = [];
  const h = (t: string) => lines.push('', `==== ${t} ====`);
  lines.push('OmniQuad Hub bug report', `Made: ${i.at.toISOString()}`, `App: ${i.appVersion} on ${i.platform}`);
  h('What happened (your words)');
  lines.push(i.description.trim() || '(no description)');
  h('Connection right now');
  lines.push(JSON.stringify(i.state, null, 2));
  h(`Recent errors (${i.errors.length})`);
  lines.push(...(i.errors.length ? i.errors.slice(-50).map((e) => `${e.at}  [${e.where}] ${e.message}`) : ['none']));
  h('Journal (newest 60)');
  lines.push(...i.journal.slice(0, 60).map((e) => `${e.at}  ${e.kind}: ${e.text}${e.file ? ` (${e.file})` : ''}`));
  h(`Latest backup${i.latestBackup ? `: ${i.latestBackup.name}` : ''}`);
  lines.push(i.latestBackup?.text.trim() ?? 'none');
  return lines.join('\n').replace(KEY_LIKE, 'sk-ant-[removed]') + '\n';
}
