import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { contributions, loadPipeline, predictProba, transform, type NeuroModel, type Pipeline } from './neuroModel';
import { applyAdjustments, NO_CHANGE, parseRecordings } from './neuroExplain';

const file = (name: string) => readFileSync(`public/research/${name}`);
const logit = (p: number) => Math.log(p / (1 - p));
let model: NeuroModel;
let pipe: Pipeline;

beforeAll(async () => {
  model = JSON.parse(file('neuro-model.json').toString());
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(file(model.pipeline.bin))));
  pipe = await loadPipeline(model);
});

describe('exported model', () => {
  it('gives the same probability as the Python model for every held-out subject', () => {
    for (const s of model.subjects) expect(predictProba(model, s.z)).toBeCloseTo(s.p, 4);
  });

  it('reproduces the reported held-out accuracy', () => {
    const correct = model.subjects.filter((s) => Number(predictProba(model, s.z) >= 0.5) === s.truth).length;
    expect(correct).toBe(model.metrics.heldout_correct);
  });

  it('gets the same answer from raw recordings as from the stored components', () => {
    model.subjects.forEach((s, i) => {
      expect(predictProba(model, transform(pipe, pipe.examples[i]).z)).toBeCloseTo(s.p, 2);
    });
  });

  it('has contributions that add up to the prediction', () => {
    for (const s of model.subjects) {
      const { phi, bias } = contributions(model, s.z);
      expect(bias + phi.reduce((a, b) => a + b, 0)).toBeCloseTo(logit(predictProba(model, s.z)), 5);
    }
  });
});

describe('uploaded recordings', () => {
  it('reads the sample file', () => {
    const recordings = parseRecordings(pipe, file('sample-eeg.csv').toString());
    expect(recordings.length).toBeGreaterThan(0);
    for (const r of recordings) expect(r.matched).toBe(pipe.R);
  });

  it('rejects files without the EEG columns', () => {
    expect(() => parseRecordings(pipe, 'a,b\n1,2')).toThrow(/Only 0 of/);
    expect(() => parseRecordings(pipe, 'a,b')).toThrow(/header row/);
  });

  it('leaves a recording unchanged when no slider has moved', () => {
    expect([...applyAdjustments(model, pipe.examples[0], NO_CHANGE)]).toEqual([...pipe.examples[0]]);
  });
});
