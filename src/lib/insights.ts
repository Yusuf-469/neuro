import type { EEGSession } from '../types/firebase';

export interface Insight {
  text: string;
  highlight: string;
  suffix: string;
}

const PERIODS = [
  { name: 'morning', from: 5, to: 12 },
  { name: 'afternoon', from: 12, to: 17 },
  { name: 'evening', from: 17, to: 22 },
  { name: 'night', from: 22, to: 5 },
];

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function periodOf(hour: number): string {
  return PERIODS.find(({ from, to }) => (from < to ? hour >= from && hour < to : hour >= from || hour < to))!.name;
}

/** Short observations worked out from the recorded sessions. Empty when there is nothing to say. */
export function buildInsights(sessions: EEGSession[]): Insight[] {
  const recorded = sessions.filter((s) => s.summary?.totalDataPoints > 0);
  if (!recorded.length) return [];
  const insights: Insight[] = [];

  const seconds: Record<string, number> = {};
  for (const s of recorded) for (const d of s.summary.dominantStates) seconds[d.state] = (seconds[d.state] || 0) + d.duration;
  const total = Object.values(seconds).reduce((a, b) => a + b, 0);
  const top = Object.entries(seconds).sort((a, b) => b[1] - a[1])[0];
  if (top && total > 0) {
    insights.push({ text: 'Your most common state is', highlight: top[0], suffix: `(${Math.round((100 * top[1]) / total)}% of recorded time).` });
  }

  // A best time of day only means something when there are at least two to compare
  const byPeriod = new Map<string, number[]>();
  for (const s of recorded) {
    const period = periodOf(s.startedAt.toDate().getHours());
    byPeriod.set(period, [...(byPeriod.get(period) ?? []), s.summary.peakCoherence]);
  }
  if (byPeriod.size > 1) {
    const [best] = [...byPeriod].sort((a, b) => average(b[1]) - average(a[1]))[0];
    insights.push({ text: 'Left/right sync peaks highest in your', highlight: `${best} sessions`, suffix: '.' });
  }

  const quality = Math.round(average(recorded.map((s) => s.summary.averageQuality)));
  insights.push({
    text: 'Average signal quality is',
    highlight: `${quality}%`,
    suffix: quality < 60 ? '. Try adjusting the headset for better contact.' : '.',
  });
  return insights;
}
