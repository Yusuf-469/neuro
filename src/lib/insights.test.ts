import { describe, expect, it } from 'vitest';
import { buildInsights } from './insights';
import type { EEGSession } from '../types/firebase';

function session(hour: number, state: string, sync: number, quality = 80): EEGSession {
  const start = new Date(2026, 0, 5, hour);
  return {
    startedAt: { toDate: () => start },
    summary: { dominantStates: [{ state, duration: 60, percentage: 100 }], averageQuality: quality, peakCoherence: sync, totalDataPoints: 60 },
  } as unknown as EEGSession;
}

describe('buildInsights', () => {
  it('says nothing without recorded data', () => {
    expect(buildInsights([])).toEqual([]);
  });

  it('reports the most common state and its share', () => {
    const [first] = buildInsights([session(9, 'alpha', 0.5), session(9, 'alpha', 0.5), session(9, 'beta', 0.5)]);
    expect(first).toMatchObject({ highlight: 'alpha', suffix: '(67% of recorded time).' });
  });

  it('compares times of day only when there is more than one', () => {
    const highlights = (s: EEGSession[]) => buildInsights(s).map((i) => i.highlight);
    expect(highlights([session(9, 'alpha', 0.9)])).toEqual(['alpha', '80%']);
    expect(highlights([session(9, 'alpha', 0.4), session(23, 'alpha', 0.9)])).toContain('night sessions');
  });

  it('suggests adjusting the headset when quality is low', () => {
    expect(buildInsights([session(9, 'alpha', 0.5, 40)]).at(-1)?.suffix).toMatch(/adjusting the headset/);
  });
});
