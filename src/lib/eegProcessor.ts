// Turns raw EEG samples into band powers. Kept free of worker and DOM code so it can be unit tested.

import type { ProcessedEEG, BrainState } from '../types/eeg';
import { FREQUENCY_BANDS } from '../types/eeg';

type Bands = Record<BrainState, number>;
const BAND_NAMES = Object.keys(FREQUENCY_BANDS) as BrainState[];

/** Radix-2 Cooley-Tukey FFT. The size must be a power of two. */
export class FFT {
  readonly n: number;
  private cosTable: Float64Array;
  private sinTable: Float64Array;

  constructor(n: number) {
    if (n < 2 || (n & (n - 1)) !== 0) throw new Error(`FFT size must be a power of two, got ${n}`);
    this.n = n;
    this.cosTable = new Float64Array(n / 2);
    this.sinTable = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      const angle = (-2 * Math.PI * i) / n;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }
  }

  /** Power per frequency bin, from 0 Hz up to the Nyquist frequency. */
  powerSpectrum(input: ArrayLike<number>): Float64Array {
    const n = this.n;
    const real = Float64Array.from({ length: n }, (_, i) => input[i] || 0);
    const imag = new Float64Array(n);

    // Bit-reversal permutation
    for (let i = 0, j = 0; i < n; i++) {
      if (i < j) [real[i], real[j]] = [real[j], real[i]];
      let k = n >> 1;
      while (k && j >= k) {
        j -= k;
        k >>= 1;
      }
      j += k;
    }

    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      for (let i = 0; i < n; i += len) {
        for (let j = 0; j < half; j++) {
          const idx = j * (n / len);
          const cos = this.cosTable[idx];
          const sin = this.sinTable[idx];
          const a = i + j;
          const b = a + half;
          const tReal = real[b] * cos - imag[b] * sin;
          const tImag = real[b] * sin + imag[b] * cos;
          real[b] = real[a] - tReal;
          imag[b] = imag[a] - tImag;
          real[a] += tReal;
          imag[a] += tImag;
        }
      }
    }

    return Float64Array.from({ length: n / 2 + 1 }, (_, i) => real[i] * real[i] + imag[i] * imag[i]);
  }
}

const mean = (x: ArrayLike<number>) => {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i];
  return x.length ? sum / x.length : 0;
};

export class EEGProcessor {
  private fft: FFT;
  private sampleRate: number;
  private smoothingAlpha: number;
  private previousBands: Bands | null = null;
  private buffer: Float32Array[] = [];

  constructor(sampleRate = 256, fftSize = 256, smoothingAlpha = 0.3) {
    this.fft = new FFT(fftSize);
    this.sampleRate = sampleRate;
    this.smoothingAlpha = smoothingAlpha;
  }

  /** Adds one sample (one value per channel). Returns a result once a full window is ready. */
  push(sample: Float32Array): ProcessedEEG | null {
    this.buffer.push(sample);
    return this.buffer.length >= this.fft.n ? this.process() : null;
  }

  clear(): void {
    this.buffer = [];
    this.previousBands = null;
  }

  private process(): ProcessedEEG {
    const window = this.buffer;
    this.buffer = [];

    const signal = Float64Array.from(window, (s) => mean(s));
    const offset = mean(signal);
    const n = signal.length;
    // Remove the electrode offset first, otherwise the window smears it into the delta band
    const windowed = signal.map((v, i) => (v - offset) * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))));

    const bands = this.smooth(this.bandPowers(this.fft.powerSpectrum(windowed)));
    return {
      timestamp: Date.now(),
      bands,
      dominant: BAND_NAMES.reduce((best, b) => (bands[b] > bands[best] ? b : best), 'alpha' as BrainState),
      coherence: hemisphereSync(window),
      quality: signalQuality(signal, offset),
    };
  }

  /** Mean power per band as a percentage. Each bin counts once: min <= f < max. */
  private bandPowers(power: Float64Array): Bands {
    const hzPerBin = this.sampleRate / this.fft.n;
    const bands = { delta: 0, theta: 0, alpha: 0, beta: 0, gamma: 0 };
    let total = 0;
    for (const name of BAND_NAMES) {
      const { min, max } = FREQUENCY_BANDS[name];
      let sum = 0;
      let count = 0;
      for (let i = 1; i < power.length; i++) {
        const f = i * hzPerBin;
        if (f >= min && f < max) {
          sum += power[i];
          count++;
        }
      }
      bands[name] = count ? sum / count : 0;
      total += bands[name];
    }
    if (total > 0) for (const name of BAND_NAMES) bands[name] = (bands[name] / total) * 100;
    return bands;
  }

  /** Exponential moving average, so the display doesn't jump between windows. */
  private smooth(bands: Bands): Bands {
    const prev = this.previousBands;
    if (prev) for (const b of BAND_NAMES) bands[b] = this.smoothingAlpha * bands[b] + (1 - this.smoothingAlpha) * prev[b];
    this.previousBands = { ...bands };
    return bands;
  }
}

/** 0-100. Low when the offset dwarfs the signal (poor contact); 0 for a flat line. */
function signalQuality(signal: Float64Array, offset: number): number {
  const variance = mean(signal.map((v) => (v - offset) ** 2));
  if (variance === 0) return 0;
  return Math.round((100 * variance) / (variance + offset * offset));
}

/**
 * How closely the left and right sides move together, 0-1: the absolute correlation between the
 * averaged left (first half) and right (second half) channels, e.g. TP9+AF7 against AF8+TP10.
 */
function hemisphereSync(window: Float32Array[]): number {
  const half = Math.floor(window[0].length / 2);
  if (half === 0) return 0;
  const left = window.map((s) => mean(s.subarray(0, half)));
  const right = window.map((s) => mean(s.subarray(half)));
  const ml = mean(left);
  const mr = mean(right);
  let cov = 0;
  let vl = 0;
  let vr = 0;
  for (let i = 0; i < left.length; i++) {
    const a = left[i] - ml;
    const b = right[i] - mr;
    cov += a * b;
    vl += a * a;
    vr += b * b;
  }
  return vl && vr ? Math.min(1, Math.abs(cov) / Math.sqrt(vl * vr)) : 0;
}
