import { describe, expect, it } from 'vitest';
import { BF45_DEFAULT_RATES, convertToActual, rateAt, rateSummary, ratesFromDiff, ratesFromValues, ratesToValues, actualRateSet, maxRateWords } from '../src/core/rates';

describe('rates maths', () => {
  it('ACTUAL rates: center and max match the settings', () => {
    const s = ratesFromValues({ rates_type: 'ACTUAL', roll_rc_rate: '20', roll_srate: '67', roll_expo: '54' });
    const r = rateSummary(s, 'roll');
    expect(r.centerDps).toBe(200);
    expect(r.maxDps).toBe(670);
    expect(rateAt(s, 'roll', -1)).toBeCloseTo(-670, 5);
  });
  it('Betaflight rates: rc 1.00, super 0.70 gives ~667 deg/s', () => {
    const s = ratesFromValues({ rates_type: 'BETAFLIGHT', roll_rc_rate: '100', roll_srate: '70', roll_expo: '0' });
    expect(rateAt(s, 'roll', 1)).toBeCloseTo(666.67, 1);
    expect(rateSummary(s, 'roll').centerDps).toBe(200);
  });
  it('Betaflight rc_rate above 2.0 gets the extra boost', () => {
    const s = ratesFromValues({ rates_type: 'BETAFLIGHT', roll_rc_rate: '210', roll_srate: '0', roll_expo: '0' });
    expect(rateAt(s, 'roll', 1)).toBeCloseTo(200 * (2.1 + 14.54 * 0.1), 3);
  });
  it('rate limit caps the curve', () => {
    const s = ratesFromValues({ rates_type: 'BETAFLIGHT', roll_rc_rate: '200', roll_srate: '90', roll_rate_limit: '1200' });
    expect(rateAt(s, 'roll', 1)).toBe(1200);
  });
  it('KISS, RACEFLIGHT and QUICK give sane max rates', () => {
    expect(rateAt(ratesFromValues({ rates_type: 'KISS', roll_rc_rate: '100', roll_srate: '70', roll_expo: '0' }), 'roll', 1)).toBeCloseTo(666.67, 1);
    expect(rateAt(ratesFromValues({ rates_type: 'RACEFLIGHT', roll_rc_rate: '37', roll_srate: '80', roll_expo: '50' }), 'roll', 1)).toBeCloseTo(666, 0);
    expect(rateAt(ratesFromValues({ rates_type: 'QUICK', roll_rc_rate: '100', roll_srate: '67', roll_expo: '0' }), 'roll', 1)).toBeCloseTo(670, 0);
  });
  it('converts other types to ACTUAL with the same center and max', () => {
    const bf = ratesFromValues({ rates_type: 'BETAFLIGHT', roll_rc_rate: '100', roll_srate: '70', roll_expo: '20', pitch_rc_rate: '100', pitch_srate: '70', yaw_rc_rate: '100', yaw_srate: '60' });
    const a = convertToActual(bf);
    expect(a.type).toBe('ACTUAL');
    expect(Math.abs(rateSummary(a, 'roll').maxDps - rateSummary(bf, 'roll').maxDps)).toBeLessThanOrEqual(5);
    // curve shape close everywhere
    for (const s of [0.25, 0.5, 0.75]) expect(Math.abs(rateAt(a, 'roll', s) - rateAt(bf, 'roll', s))).toBeLessThan(60);
  });
  it('defaults fill missing values and round trip to CLI values', () => {
    const s = ratesFromValues({});
    expect(s).toEqual(BF45_DEFAULT_RATES);
    expect(ratesToValues(actualRateSet([200, 670, 0.54], [200, 670, 0.54], [200, 500, 0.3]))).toMatchObject({ rates_type: 'ACTUAL', roll_rc_rate: '20', roll_srate: '67', roll_expo: '54', yaw_srate: '50', yaw_expo: '30' });
  });
  it('reads rates from a diff, using the selected rate profile', () => {
    const diff = `# Betaflight / STM32F405 (S405) 4.5.5\nrateprofile 0\nset roll_srate = 50\nrateprofile 1\nset rates_type = BETAFLIGHT\nset roll_rc_rate = 100\n\n# restore original rateprofile selection\nrateprofile 1\n`;
    const r = ratesFromDiff(diff)!;
    expect(r.rateprofile).toBe(1);
    expect(r.set.type).toBe('BETAFLIGHT');
    expect(r.set.axes.roll.rc).toBe(100);
    expect(ratesFromDiff('hello')).toBeUndefined();
  });
  it('has plain words for max rate', () => {
    expect(maxRateWords(450)).toMatch(/learning/);
    expect(maxRateWords(670)).toMatch(/freestyle/);
  });
});
