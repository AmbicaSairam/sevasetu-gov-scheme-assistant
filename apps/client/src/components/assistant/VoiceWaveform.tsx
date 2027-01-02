import { motion } from 'framer-motion';

interface VoiceWaveformProps {
  levels: number[];
  active: boolean;
  tone?: 'saffron' | 'emerald' | 'ruby';
}

export function VoiceWaveform({ levels, active, tone = 'saffron' }: VoiceWaveformProps) {
  const gradClass =
    tone === 'emerald'
      ? 'from-emerald-500 via-teal-400 to-cyan-400'
      : tone === 'ruby'
        ? 'from-rose-500 via-orange-500 to-amber-400'
        : 'from-orange-500 via-amber-400 to-emerald-500';

  return (
    <div className="flex h-9 items-center gap-[3px] px-1.5" aria-hidden="true">
      {levels.map((lvl, idx) => (
        <motion.span
          key={idx}
          animate={{
            height: active ? `${Math.max(20, Math.round(lvl * 100))}%` : '22%',
            opacity: active ? 0.95 : 0.45,
          }}
          transition={{ type: 'spring', stiffness: 380, damping: 22 }}
          className={`w-[3.5px] rounded-full bg-gradient-to-t ${gradClass}`}
        />
      ))}
    </div>
  );
}
