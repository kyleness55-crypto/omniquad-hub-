import table from './settings-table.json';

export interface SettingInfo {
  scope: 'master' | 'profile' | 'rateprofile';
  type: string;
  min?: number;
  max?: number;
  lookup?: string;
  array?: boolean;
}

/** Betaflight 4.5.5 CLI settings, generated from the firmware source (scripts/make-settings-table.mjs). */
export const SETTINGS: Readonly<Record<string, SettingInfo>> = table as Record<string, SettingInfo>;

export const PROFILE_SETTINGS: ReadonlySet<string> = new Set(
  Object.entries(SETTINGS).filter(([, s]) => s.scope === 'profile').map(([n]) => n),
);

/** Range check for a numeric value; undefined when the setting has no known numeric range. */
export function checkRange(name: string, value: number): string | undefined {
  const s = SETTINGS[name];
  if (!s) return `${name} is not a Betaflight 4.5 setting.`;
  if (s.min !== undefined && value < s.min) return `${name} can't be lower than ${s.min}.`;
  if (s.max !== undefined && value > s.max) return `${name} can't be higher than ${s.max}.`;
  return undefined;
}
