import { useEffect } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion';

const AMBIENT_SPARKS = [
  { left: '8%', top: '18%', size: 5, delay: '0s', duration: '6.5s', color: 'bg-amber-400/60' },
  { left: '19%', top: '72%', size: 4, delay: '1.1s', duration: '7.5s', color: 'bg-teal-400/55' },
  { left: '34%', top: '12%', size: 3, delay: '2.2s', duration: '8.2s', color: 'bg-orange-400/55' },
  { left: '52%', top: '82%', size: 5, delay: '0.6s', duration: '6.8s', color: 'bg-emerald-400/55' },
  { left: '71%', top: '20%', size: 4, delay: '1.7s', duration: '7.8s', color: 'bg-indigo-400/50' },
  { left: '86%', top: '64%', size: 6, delay: '0.9s', duration: '7.2s', color: 'bg-amber-400/55' },
  { left: '92%', top: '28%', size: 3, delay: '2.8s', duration: '8.6s', color: 'bg-teal-400/50' },
  { left: '63%', top: '44%', size: 3, delay: '1.4s', duration: '9.0s', color: 'bg-orange-400/45' },
  { left: '14%', top: '46%', size: 4, delay: '2.0s', duration: '7.4s', color: 'bg-emerald-400/45' },
  { left: '44%', top: '28%', size: 3, delay: '0.3s', duration: '8.4s', color: 'bg-sky-400/45' },
];

export function AuroraBackground() {
  const rawX = useMotionValue(-600);
  const rawY = useMotionValue(-600);
  const smoothX = useSpring(rawX, { stiffness: 150, damping: 28, mass: 0.6 });
  const smoothY = useSpring(rawY, { stiffness: 150, damping: 28, mass: 0.6 });

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [rawX, rawY]);

  const cursorGlow = useMotionTemplate`radial-gradient(560px circle at ${smoothX}px ${smoothY}px, rgba(234, 88, 12, 0.11), rgba(13, 148, 136, 0.065) 42%, transparent 70%)`;

  return (
    <div aria-hidden="true" className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Living Sovereign Aurora Mesh Orbs */}
      <div className="aurora-orb-a absolute -left-24 -top-28 h-[34rem] w-[34rem] rounded-full bg-gradient-to-br from-orange-400/25 via-amber-300/20 to-transparent blur-3xl dark:from-orange-500/[0.22] dark:via-amber-500/[0.14]" />
      <div className="aurora-orb-b absolute -right-24 top-12 h-[38rem] w-[38rem] rounded-full bg-gradient-to-bl from-teal-400/[0.22] via-emerald-400/[0.16] to-transparent blur-3xl dark:from-teal-500/20 dark:via-emerald-500/[0.14]" />
      <div className="aurora-orb-c absolute -bottom-32 left-1/3 h-[36rem] w-[36rem] rounded-full bg-gradient-to-tr from-indigo-400/[0.18] via-sky-300/[0.16] to-transparent blur-3xl dark:from-indigo-500/[0.22] dark:via-violet-500/[0.14]" />

      {/* Architectural Dot Lattice */}
      <div className="aurora-grid absolute inset-0" />

      {/* Soft Grain Overlay */}
      <div className="grain-overlay absolute inset-0" />

      {/* Ambient Floating Sparkles */}
      <div className="hidden md:block">
        {AMBIENT_SPARKS.map((s, idx) => (
          <span
            key={idx}
            className={`absolute rounded-full ${s.color}`}
            style={{
              left: s.left,
              top: s.top,
              width: s.size,
              height: s.size,
              animation: `floatGentle ${s.duration} ease-in-out ${s.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* 60fps GPU Cursor Spotlight */}
      <motion.div className="hidden h-full w-full md:block" style={{ background: cursorGlow }} />
    </div>
  );
}
