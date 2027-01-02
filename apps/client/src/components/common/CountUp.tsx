import { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';

interface CountUpProps {
  value: number;
  suffix?: string;
  duration?: number;
  className?: string;
}

export function CountUp({ value, suffix = '', duration = 0.85, className = '' }: CountUpProps) {
  const [display, setDisplay] = useState(0);
  const currentRef = useRef(0);

  useEffect(() => {
    const controls = animate(currentRef.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        const rounded = Math.round(latest);
        currentRef.current = rounded;
        setDisplay(rounded);
      },
    });
    return () => controls.stop();
  }, [value, duration]);

  return (
    <span className={className}>
      {display.toLocaleString('en-IN')}
      {suffix}
    </span>
  );
}
