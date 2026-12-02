/** A tiny `process` for code written for Node. */
export const process = {
  platform: 'android',
  env: {} as Record<string, string | undefined>,
  versions: {} as Record<string, string>,
  argv: [] as string[],
  on() { return process; },
  cwd: () => '/',
  nextTick: (fn: (...a: unknown[]) => void, ...a: unknown[]) => queueMicrotask(() => fn(...a)),
};
