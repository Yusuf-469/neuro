import { useState } from 'react';

interface ParticlesProps {
  count: number;
  colors: string[];
  /** Smallest and largest diameter in px */
  size?: [number, number];
}

const between = (min: number, max: number) => min + Math.random() * (max - min);

/** Slow floating dots behind a screen. Positions are picked once, so re-renders don't move them. */
export function Particles({ count, colors, size = [4, 4] }: ParticlesProps) {
  const [particles] = useState(() =>
    Array.from({ length: count }, (_, i) => {
      const diameter = `${between(...size)}px`;
      return {
        width: diameter,
        height: diameter,
        backgroundColor: colors[i % colors.length],
        left: `${between(0, 100)}%`,
        top: `${between(0, 100)}%`,
        animationDelay: `${between(0, 5)}s`,
        animationDuration: `${between(4, 9)}s`,
      };
    }),
  );

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {particles.map((style, i) => (
        <div key={i} className="absolute rounded-full animate-float" style={style} />
      ))}
    </div>
  );
}
