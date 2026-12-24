import { useEEGStore } from '../stores/eegStore';
import type { EEGStream } from '../types/eeg';

const worker = new Worker(new URL('../workers/fft.worker.ts', import.meta.url), { type: 'module' });

worker.onmessage = (event) => {
  const store = useEEGStore.getState();
  // A window can finish just after the session was stopped
  if (event.data.type === 'processed' && store.isStreaming) store.addEEGData(event.data.data);
};
worker.onerror = (error) => console.error('FFT worker error:', error);

/** Starts a fresh analysis at the headset's sampling rate. */
export function startProcessing(sampleRate: number): void {
  worker.postMessage({ type: 'config', data: { sampleRate } });
}

export function processSample(sample: EEGStream): void {
  worker.postMessage({ type: 'process', data: { raw: sample.raw } });
}
