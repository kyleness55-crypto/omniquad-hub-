// Builds src/core/settings-table.json from the Betaflight 4.5.5 settings table
// (parsed from src/main/cli/settings.c, see docs/reference). Usage: node scripts/make-settings-table.mjs <tsv>
import { readFileSync, writeFileSync } from 'node:fs';

const MACROS = {
  PID_GAIN_MAX: 250, F_GAIN_MAX: 1000, LPF_MAX_HZ: 1000, DYN_LPF_MAX_HZ: 1000, D_MIN_GAIN_MAX: 250,
  MAX_PID_PROCESS_DENOM: 16, TPA_MAX: 100, ITERM_ACCELERATOR_GAIN_OFF: 0, ITERM_ACCELERATOR_GAIN_MAX: 250,
  CONTROL_RATE_CONFIG_RC_EXPO_MAX: 100, CONTROL_RATE_CONFIG_RC_RATES_MAX: 255, CONTROL_RATE_CONFIG_RATE_MAX: 255,
  CONTROL_RATE_CONFIG_RATE_LIMIT_MIN: 200, CONTROL_RATE_CONFIG_RATE_LIMIT_MAX: 1998, DYN_NOTCH_COUNT_MAX: 5,
  SIMPLIFIED_TUNING_PIDS_MIN: 0, SIMPLIFIED_TUNING_FILTERS_MIN: 10, SIMPLIFIED_TUNING_MAX: 200,
  PWM_RANGE_MIN: 1000, PWM_RANGE_MAX: 2000, UINT8_MAX: 255, UINT16_MAX: 65535,
};
const val = (s) => {
  s = s.trim();
  if (/^-?\d+$/.test(s)) return Number(s);
  return s in MACROS ? MACROS[s] : null;
};

const src = process.argv[2] ?? 'docs/reference/bf455_cli_settings.tsv';
const out = {};
for (const line of readFileSync(src, 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [name, flags, range] = line.split('\t');
  const scope = flags.includes('PROFILE_RATE_VALUE') ? 'rateprofile' : flags.includes('PROFILE_VALUE') ? 'profile' : 'master';
  const entry = { scope, type: flags.includes('MODE_STRING') ? 'STRING' : flags.split('|')[0] };
  const mm = range?.match(/^\[(.*),(.*)\]$/);
  if (mm) {
    const min = val(mm[1]);
    const max = val(mm[2]);
    if (min !== null) entry.min = min;
    if (max !== null) entry.max = max;
  } else if (range?.startsWith('lookup:')) {
    entry.lookup = range.slice(7);
  } else if (range === 'array') {
    entry.array = true;
  }
  out[name] = entry;
}
writeFileSync('src/core/settings-table.json', JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${Object.keys(out).length} settings`);
