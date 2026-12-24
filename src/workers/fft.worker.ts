// Runs the EEG processing off the main thread so it never blocks the UI.

import { EEGProcessor } from '../lib/eegProcessor';

let processor = new EEGProcessor();

self.onmessage = (event: MessageEvent) => {
  const { type, data } = event.data;

  switch (type) {
    case 'process': {
      const result = processor.push(data.raw);
      if (result) self.postMessage({ type: 'processed', data: result });
      break;
    }
    case 'config':
      processor = new EEGProcessor(data.sampleRate);
      break;
    case 'clear':
      processor.clear();
      break;
    default:
      console.warn('Unknown message type:', type);
  }
};
