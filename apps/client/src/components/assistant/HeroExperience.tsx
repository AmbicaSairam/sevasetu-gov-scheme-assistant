import { type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Flame,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  ShieldCheck,
  Sparkles,
  Sprout,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type { SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';
import { CountUp } from '../common/CountUp.tsx';
import { TiltCard } from '../common/TiltCard.tsx';

interface HeroExperienceProps {
  language: SupportedLanguage;
  schemesCount: number;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  onSelectPrompt: (prompt: string) => void;
  composerSlot: ReactNode;
}

const SCENARIO_STYLE = [
  {
    icon: UserCheck,
    gradient: 'from-orange-500 to-amber-500',
    glow: 'group-hover:shadow-orange-500/20',
    chipBg: 'bg-orange-500/10 text-civic-saffron',
  },
  {
    icon: Sprout,
    gradient: 'from-emerald-500 to-teal-500',
    glow: 'group-hover:shadow-emerald-500/20',
    chipBg: 'bg-emerald-500/10 text-civic-emerald',
  },
  {
    icon: GraduationCap,
    gradient: 'from-indigo-500 to-sky-500',
    glow: 'group-hover:shadow-indigo-500/20',
    chipBg: 'bg-indigo-500/10 text-civic-indigo',
  },
  {
    icon: HeartPulse,
    gradient: 'from-rose-500 to-pink-500',
    glow: 'group-hover:shadow-rose-500/20',
    chipBg: 'bg-rose-500/10 text-civic-ruby',
  },
];

const CATEGORY_ITEMS = [
  { key: 'pension', icon: Users, accent: 'hover:border-orange-400/60 hover:text-orange-600 dark:hover:text-orange-300' },
  { key: 'farmer', icon: Sprout, accent: 'hover:border-emerald-400/60 hover:text-emerald-600 dark:hover:text-emerald-300' },
  { key: 'health', icon: HeartPulse, accent: 'hover:border-rose-400/60 hover:text-rose-600 dark:hover:text-rose-300' },
  { key: 'education', icon: GraduationCap, accent: 'hover:border-indigo-400/60 hover:text-indigo-600 dark:hover:text-indigo-300' },
  { key: 'housing', icon: Home, accent: 'hover:border-sky-400/60 hover:text-sky-600 dark:hover:text-sky-300' },
  { key: 'livelihood', icon: Wrench, accent: 'hover:border-amber-400/60 hover:text-amber-600 dark:hover:text-amber-300' },
  { key: 'clean_energy', icon: Flame, accent: 'hover:border-teal-400/60 hover:text-teal-600 dark:hover:text-teal-300' },
];

export function HeroExperience({
  language,
  schemesCount,
  autoSpeak,
  onToggleAutoSpeak,
  onSelectPrompt,
  composerSlot,
}: HeroExperienceProps) {
  const t = UI_STRINGS[language];
  const activeSchemeTotal = schemesCount > 0 ? schemesCount : 29;

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 pb-8 pt-8 sm:px-8 sm:pt-14">
      {/* Centerpiece Hero */}
      <div className="mx-auto max-w-4xl space-y-7 text-center">
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-civic-border/90 bg-civic-paper/80 px-4 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md"
        >
          <span className="inline-flex h-2 w-2 rounded-full bg-civic-emerald shadow-[0_0_8px_rgba(16,185,129,0.75)]" />
          <span className="uppercase tracking-[0.12em] text-civic-slate">
            {t.eyebrowJurisdictions}
          </span>
          <span className="hidden h-3 w-px bg-civic-border sm:inline-block" />
          <span className="hidden items-center gap-1 text-civic-saffron sm:inline-flex">
            <Sparkles className="h-3 w-3" />
            {activeSchemeTotal} {t.heroBadgeCount}
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="font-display text-4xl font-extrabold leading-[1.12] tracking-tight text-civic-ink sm:text-6xl"
        >
          <span>{t.heroHeadlinePrefix} </span>
          <span className="gradient-text-civic">{t.heroHeadlineAccent}</span>{' '}
          <span>{t.heroHeadlineSuffix}</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-2xl text-base leading-relaxed text-civic-slate sm:text-lg"
        >
          {t.heroSubtitle}
        </motion.p>

        {/* Holographic Beam Composer */}
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-3xl text-left"
        >
          {composerSlot}
        </motion.div>

        {/* Trust Bar + Voice Replies Toggle */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.34, duration: 0.4 }}
          className="flex flex-wrap items-center justify-center gap-3 text-xs font-medium text-civic-slate"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-civic-border/70 bg-civic-paper/65 px-3 py-1 backdrop-blur-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-civic-emerald" />
            <span>{t.privacyNotice}</span>
          </span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={onToggleAutoSpeak}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold transition-all ${
              autoSpeak
                ? 'border-civic-saffron/45 bg-civic-saffron/10 text-civic-saffron shadow-sm'
                : 'border-civic-border/80 bg-civic-paper/65 text-civic-slate hover:text-civic-ink'
            }`}
          >
            {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>{t.autoSpeakLabel}</span>
            <span className="rounded bg-civic-paper/80 px-1.5 py-0.5 text-[10px] font-bold uppercase text-civic-ink">
              {language.toUpperCase()}
            </span>
          </motion.button>
        </motion.div>
      </div>

      {/* Category Constellation Chips */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.38, duration: 0.45 }}
        className="space-y-3 text-center"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-civic-slate">
          {t.browseCategoryTitle}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {CATEGORY_ITEMS.map((cat, idx) => {
            const Icon = cat.icon;
            return (
              <motion.button
                key={cat.key}
                type="button"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 + idx * 0.04 }}
                whileHover={{ y: -2, scale: 1.04 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => onSelectPrompt(t.categoryPrompts[cat.key] ?? '')}
                className={`glass-panel inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-civic-ink transition-all ${cat.accent}`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.categories[cat.key] ?? cat.key}</span>
              </motion.button>
            );
          })}
        </div>
      </motion.div>

      {/* Live Animated KPI Strip */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.44, duration: 0.5 }}
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        {[
          { value: activeSchemeTotal, suffix: '+', label: t.statsLabels.schemes, color: 'text-civic-saffron', icon: Landmark },
          { value: 3, suffix: '', label: t.statsLabels.languages, color: 'text-civic-teal', icon: Volume2 },
          { value: 100, suffix: '%', label: t.statsLabels.accuracy, color: 'text-civic-emerald', icon: ShieldCheck },
          { value: 0, suffix: '', label: t.statsLabels.login, color: 'text-civic-indigo', icon: UserCheck },
        ].map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              whileHover={{ y: -3 }}
              className="glass-panel flex items-center gap-3.5 rounded-2xl p-4 sm:p-5"
            >
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-civic-sand/80 ${stat.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className={`font-display text-2xl font-extrabold leading-none sm:text-3xl ${stat.color}`}>
                  <CountUp value={stat.value} suffix={stat.suffix} duration={0.9 + idx * 0.15} />
                </p>
                <p className="mt-1 truncate text-xs font-medium text-civic-slate">{stat.label}</p>
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Interactive 3D Bento Citizen Scenarios */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.5 }}
        className="space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-civic-slate">
            {t.starterTitle}
          </h2>
          <span className="h-px flex-1 bg-gradient-to-r from-civic-border to-transparent ml-4" />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {t.starters.map((starter, idx) => {
            const style = SCENARIO_STYLE[idx % SCENARIO_STYLE.length];
            const Icon = style.icon;
            return (
              <TiltCard key={idx} maxTilt={4}>
                <button
                  type="button"
                  onClick={() => onSelectPrompt(starter.prompt)}
                  className={`glass-panel group flex h-full w-full items-start gap-4 rounded-2xl p-5 text-left transition-all duration-200 hover:border-civic-saffron/40 hover:shadow-hover ${style.glow}`}
                >
                  <div
                    className={`relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${style.gradient} text-white shadow-md transition-transform duration-300 group-hover:rotate-3 group-hover:scale-110`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="relative z-10 min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-civic-ink transition-colors group-hover:text-civic-saffron sm:text-base">
                        {starter.label}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-civic-slate transition-transform duration-200 group-hover:translate-x-1.5 group-hover:text-civic-saffron" />
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-civic-slate sm:text-sm">
                      {starter.prompt}
                    </p>
                  </div>
                </button>
              </TiltCard>
            );
          })}
        </div>
      </motion.div>

      {/* Elegant 3-Step Visual Journey */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.58, duration: 0.5 }}
        className="grid gap-4 md:grid-cols-3"
      >
        {t.journeySteps.map((s, idx) => (
          <div
            key={s.step}
            className="glass-panel relative overflow-hidden rounded-2xl p-5"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-3 -top-4 font-display text-6xl font-extrabold text-civic-ink/[0.04]"
            >
              {s.step}
            </div>
            <span
              className={`inline-flex rounded-lg px-2.5 py-1 font-mono text-xs font-bold text-white ${
                idx === 0
                  ? 'bg-gradient-to-r from-orange-500 to-amber-500'
                  : idx === 1
                    ? 'bg-gradient-to-r from-indigo-500 to-sky-500'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-500'
              }`}
            >
              {s.step}
            </span>
            <h3 className="mt-3 font-display text-base font-bold text-civic-ink">{s.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-civic-slate sm:text-sm">{s.desc}</p>
          </div>
        ))}
      </motion.div>
    </div>
  );
}
