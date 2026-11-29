/** File name for an automatic `diff all` backup, e.g. diff_2026-11-29_1542.txt (local time). */
export function backupFileName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `diff_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.txt`;
}

export function backupHeader(d: Date, summary: string): string {
  return `# OmniQuad Hub automatic backup\n# ${d.toString()}\n# ${summary}\n\n`;
}
