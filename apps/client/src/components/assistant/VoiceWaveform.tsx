import { motion } from 'framer-motion';

interface VoiceWaveformProps {
  levels: number[];
  active: boolean;
}

export function VoiceWaveform({ levels, active }: VoiceWaveformProps) {
  return (
    <div
      className="flex h-8 items-center gap-1 px-2"
      aria-hidden="true"
    >
      {levels.map((lvl, idx) => (
        <motion.span
          key={idx}
          animate={{
            height: active ? `${Math.max(18, Math.round(lvl * 100))}%` : '22%',
            opacity: active ? 0.95 : 0.4,
          }}
          transition={{ duration: 0.12 }}
          className="w-1 rounded-full bg-civic-saffron"
        />
      ))}
    </div>
  );
}
