import { describe, it, expect } from 'vitest';
import { buildBugReport, bugReportFileName } from '../src/core/bugreport';

describe('bug report', () => {
  const r = buildBugReport({
    at: new Date(2026, 10, 30, 9, 5, 7),
    description: 'Save button did nothing',
    appVersion: '0.8.0',
    platform: 'win32',
    state: { mode: 'betaflight', unsaved: true },
    journal: [{ at: '2026-11-30T15:00:00Z', kind: 'change', text: 'set x' }],
    errors: [{ at: 'now', where: 'tune:apply', message: 'boom with key sk-ant-api03-SECRET_value' }],
    latestBackup: { name: 'diff_1.txt', text: 'set motor_output_limit = 92' },
  });
  it('has every section', () => {
    for (const s of ['Save button did nothing', 'betaflight', 'tune:apply', 'set x', 'motor_output_limit = 92', '0.8.0']) expect(r).toContain(s);
  });
  it('never leaks an API key', () => expect(r).not.toContain('SECRET'));
  it('names the file by date', () => expect(bugReportFileName(new Date(2026, 10, 30, 9, 5, 7))).toBe('bug-report_20261130_090507.txt'));
});
