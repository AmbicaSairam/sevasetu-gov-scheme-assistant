import { useEffect } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion';

/**
 * Renders a subtle warm ambient glow that smoothly follows pointer movement at 60fps
 * without triggering React re-renders.
 */
export function CursorSpotlight() {
  const rawX = useMotionValue(-400);
  const rawY = useMotionValue(-400);

  const smoothX = useSpring(rawX, { stiffness: 180, damping: 28, mass: 0.5 });
  const smoothY = useSpring(rawY, { stiffness: 180, damping: 28, mass: 0.5 });

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [rawX, rawY]);

  const background = useMotionTemplate`radial-gradient(520px circle at ${smoothX}px ${smoothY}px, rgba(194, 89, 26, 0.065), rgba(23, 43, 77, 0.03) 45%, transparent 72%)`;

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 hidden md:block"
      style={{ background }}
    />
  );
}
