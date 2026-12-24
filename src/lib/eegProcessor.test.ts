import { describe, expect, it } from 'vitest';
import { EEGProcessor, FFT } from './eegProcessor';
import type { ProcessedEEG } from '../types/eeg';

/** One window of a sine wave on all four channels. */
function run(p: EEGProcessor, hz: number, { rate = 256, n = 256, offset = 0, amp = 20 } = {}): ProcessedEEG {
  let out: ProcessedEEG | null = null;
  for (let i = 0; i < n; i++) {
    out = p.push(new Float32Array(4).fill(offset + amp * Math.sin((2 * Math.PI * hz * i) / rate))) ?? out;
  }
  if (!out) throw new Error('no window was produced');
  return out;
}

describe('FFT', () => {
  it('puts a pure tone in its own bin', () => {
    const tone = Array.from({ length: 64 }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / 64));
    const power = new FFT(64).powerSpectrum(tone);
    expect(power.indexOf(Math.max(...power))).toBe(5);
    expect(power[5]).toBeCloseTo(32 * 32, 6);
  });

  it('rejects sizes that are not a power of two', () => {
    expect(() => new FFT(200)).toThrow(/power of two/);
  });
});

describe('band powers', () => {
  it.each([
    [2, 'delta'],
    [6, 'theta'],
    [10, 'alpha'],
    [20, 'beta'],
    [40, 'gamma'],
  ])('%i Hz is dominated by %s', (hz, band) => {
    const { bands, dominant } = run(new EEGProcessor(), hz);
    expect(dominant).toBe(band);
    expect(Object.values(bands).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
  });

  it('is not pulled into delta by a constant electrode offset', () => {
    expect(run(new EEGProcessor(), 10, { offset: 500 }).dominant).toBe('alpha');
  });
});

describe('signal quality', () => {
  it('is high for a clean signal and low for a large offset', () => {
    expect(run(new EEGProcessor(), 10).quality).toBeGreaterThan(95);
    expect(run(new EEGProcessor(), 10, { offset: 500 }).quality).toBeLessThan(5);
  });

  it('is 0, not NaN, for a flat line', () => {
    expect(run(new EEGProcessor(), 0).quality).toBe(0);
  });
});
