import { motion } from 'framer-motion';

interface BrandEmblemProps {
  size?: number;
}

export function BrandEmblem({ size = 40 }: BrandEmblemProps) {
  return (
    <motion.div
      whileHover={{ rotate: [0, -6, 6, 0], scale: 1.06 }}
      transition={{ duration: 0.55 }}
      className="relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0F1B33] via-[#172B4D] to-[#0D4F4B] shadow-md ring-1 ring-white/20"
      style={{ width: size, height: size }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-0.5 -z-10 rounded-xl bg-gradient-to-tr from-orange-500/45 via-amber-400/35 to-emerald-400/45 blur-md"
      />
      <svg
        width={Math.round(size * 0.62)}
        height={Math.round(size * 0.62)}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sevaGrad" x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDBA74" />
            <stop offset="52%" stopColor="#FCD34D" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>
        <path
          d="M16 3.5L26.5 8V16.2C26.5 22.6 22 27.6 16 29.2C10 27.6 5.5 22.6 5.5 16.2V8L16 3.5Z"
          stroke="url(#sevaGrad)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <motion.path
          d="M11 16.5L14.5 20L21.5 12.5"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
      </svg>
    </motion.div>
  );
}
