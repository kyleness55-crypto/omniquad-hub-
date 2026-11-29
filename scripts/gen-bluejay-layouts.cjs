const j = require('./bluejay.json'), s = require('./settings.json'), g = require('./groups.json'), c = require('./common.json');
const OFF = { MAIN_REVISION: 0, SUB_REVISION: 1, LAYOUT_REVISION: 2, STARTUP_POWER_MIN: 4, STARTUP_BEEP: 5, DITHERING: 6, STARTUP_POWER_MAX: 7, RPM_POWER_SLOPE: 9, PWM_FREQUENCY: 10, MOTOR_DIRECTION: 11, BRAKING_STRENGTH: 16, COMMUTATION_TIMING: 21, BEEP_STRENGTH: 27, BEACON_STRENGTH: 28, BEACON_DELAY: 29, DEMAG_COMPENSATION: 31, TEMPERATURE_PROTECTION: 35, BRAKE_ON_STOP: 39, LED_CONTROL: 40, POWER_RATING: 41, FORCE_EDT_ARM: 42, THRESHOLD_48to24: 43, THRESHOLD_96to48: 44 };
const label = (k) => s[k] ?? c[k] ?? ({ '96to48Threshold': '96kHz to 48kHz threshold', '48to24Threshold': '48kHz to 24kHz threshold' })[k] ?? k;
const out = { source: 'esc-configurator (GPL-3.0) src/sources/Bluejay/settings.js + en translations', layouts: {} };
for (const [rev, v] of Object.entries(j)) {
  const conv = (x, individual) => {
    if (!(x.name in OFF)) return null;
    const f = { name: x.name, offset: OFF[x.name], type: x.type, label: label(x.label), group: x.group ? (g[x.group] ?? x.group) : 'General', individual };
    if (x.options) f.options = x.options;
    if (x.type === 'number') Object.assign(f, { min: x.min, max: x.max, step: x.step, ...(x.displayFactor ? { factor: x.displayFactor, offsetDisplay: x.displayOffset, precision: x.displayPrecision ?? 0 } : {}) });
    if (x.visibleIfPwmDynamic) f.onlyIfPwmDynamic = true;
    return f;
  };
  const fields = [...v.common.map((x) => conv(x, false)), ...v.individual.map((x) => conv(x, true))].filter(Boolean);
  const missing = [...v.common, ...v.individual].filter((x) => !(x.name in OFF) && !x.name.startsWith('STARTUP_MELODY')).map((x) => x.name);
  if (missing.length) console.error(rev, 'missing offsets', missing);
  out.layouts[rev] = { fields, defaults: v.defaults };
}
console.log(JSON.stringify(out, null, 1));
