import { useMemo } from 'react';
import { motion } from 'framer-motion';

interface ConfettiBurstProps {
  triggerKey: number;
}

const COLORS = ['#F97316', '#F59E0B', '#10B981', '#14B8A6', '#3B82F6', '#EC4899'];

export function ConfettiBurst({ triggerKey }: ConfettiBurstProps) {
  const particles = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (idx / 24) * Math.PI * 2 + (idx % 3) * 0.1;
        const distance = 70 + (idx % 5) * 28;
        return {
          id: `${triggerKey}-${idx}`,
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance - 24,
          rotate: (idx % 2 === 0 ? 1 : -1) * (140 + (idx % 4) * 50),
          color: COLORS[idx % COLORS.length],
          size: 5 + (idx % 3) * 2.5,
          round: idx % 2 === 0,
        };
      }),
    [triggerKey]
  );

  if (triggerKey <= 0) return null;

  return (
    <div aria-hidden="true" className="no-print pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden">
      {particles.map((p) => (
        <motion.span
          key={p.id}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: p.y, scale: [0, 1.15, 0.7], opacity: [1, 1, 0], rotate: p.rotate }}
          transition={{ duration: 1.05, ease: [0.16, 1, 0.3, 1] }}
          className={`absolute ${p.round ? 'rounded-full' : 'rounded-sm'}`}
          style={{
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
          }}
        />
      ))}
    </div>
  );
}
