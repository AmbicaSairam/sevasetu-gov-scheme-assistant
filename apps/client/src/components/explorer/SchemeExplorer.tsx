import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  ExternalLink,
  FileCheck2,
  Flame,
  GraduationCap,
  HeartPulse,
  Home,
  ListChecks,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Sprout,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type { SchemeCategory, SchemeDefinition, SupportedLanguage } from '@gsa/shared';
import { useAudioPlayer } from '../../hooks/useAudioPlayer.ts';
import { UI_STRINGS } from '../../i18n/translations.ts';
import { synthesizeVoice } from '../../services/api.ts';
import { CountUp } from '../common/CountUp.tsx';
import { TiltCard } from '../common/TiltCard.tsx';

interface SchemeExplorerProps {
  schemes: SchemeDefinition[];
  language: SupportedLanguage;
}

const CATEGORY_STYLE: Record<SchemeCategory, { icon: typeof Users; ribbon: string; chip: string }> = {
  pension: { icon: Users, ribbon: 'from-orange-500 to-amber-400', chip: 'bg-orange-500/[0.12] text-civic-saffron' },
  farmer: { icon: Sprout, ribbon: 'from-emerald-500 to-teal-400', chip: 'bg-emerald-500/[0.12] text-civic-emerald' },
  health: { icon: HeartPulse, ribbon: 'from-rose-500 to-pink-400', chip: 'bg-rose-500/[0.12] text-civic-ruby' },
  education: { icon: GraduationCap, ribbon: 'from-indigo-500 to-sky-400', chip: 'bg-indigo-500/[0.12] text-civic-indigo' },
  women_welfare: { icon: Sparkles, ribbon: 'from-fuchsia-500 to-pink-400', chip: 'bg-fuchsia-500/[0.12] text-fuchsia-700 dark:text-fuchsia-300' },
  housing: { icon: Home, ribbon: 'from-sky-500 to-cyan-400', chip: 'bg-sky-500/[0.12] text-sky-700 dark:text-sky-300' },
  livelihood: { icon: Wrench, ribbon: 'from-amber-500 to-yellow-400', chip: 'bg-amber-500/[0.12] text-amber-700 dark:text-amber-300' },
  clean_energy: { icon: Flame, ribbon: 'from-teal-500 to-emerald-400', chip: 'bg-teal-500/[0.12] text-civic-teal' },
};

export function SchemeExplorer({ schemes, language }: SchemeExplorerProps) {
  const t = UI_STRINGS[language];
  const [search, setSearch] = useState('');
  const [jurisdiction, setJurisdiction] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [verificationFilter, setVerificationFilter] = useState<string>('all');
  const [selectedScheme, setSelectedScheme] = useState<SchemeDefinition | null>(null);
  const player = useAudioPlayer();

  useEffect(() => {
    if (!selectedScheme) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        player.stop();
        setSelectedScheme(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedScheme, player]);

  const categories = useMemo(
    () => Array.from(new Set(schemes.map((s) => s.category))).sort(),
    [schemes]
  );

  const filtered = useMemo(() => {
    return schemes.filter((s) => {
      if (jurisdiction !== 'all' && s.jurisdiction !== jurisdiction) return false;
      if (category !== 'all' && s.category !== category) return false;
      const vStatus = s.verificationStatus ?? 'unverified';
      if (verificationFilter !== 'all' && vStatus !== verificationFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        s.name.en.toLowerCase().includes(q) ||
        s.name.te.toLowerCase().includes(q) ||
        s.name.hi.toLowerCase().includes(q) ||
        s.shortDescription[language].toLowerCase().includes(q) ||
        s.targetTags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [schemes, jurisdiction, category, verificationFilter, search, language]);

  const handleReadModalScheme = async (scheme: SchemeDefinition) => {
    const id = `modal-${scheme.id}`;
    if (player.isPlaying && player.activeMessageId === id) {
      player.stop();
      return;
    }
    const text =
      language === 'te'
        ? `${scheme.name.te}. ${scheme.benefitAmount.te}. ${scheme.benefitSummary.te}`
        : language === 'hi'
          ? `${scheme.name.hi}। ${scheme.benefitAmount.hi}। ${scheme.benefitSummary.hi}`
          : `${scheme.name.en}. ${scheme.benefitAmount.en}. ${scheme.benefitSummary.en}`;
    try {
      const tts = await synthesizeVoice(text, language);
      await player.playBase64OrUrl({
        messageId: id,
        audioBase64: tts.audioBase64,
        audioUrl: tts.audioUrl,
        mimeType: tts.mimeType,
        fallbackText: text,
        language: tts.resolvedLanguage ?? language,
        voiceName: tts.voiceName,
      });
    } catch {
      await player.playBase64OrUrl({
        messageId: id,
        fallbackText: text,
        language,
      });
    }
  };

  const jurisdictionTabs = [
    { id: 'all', label: t.allJurisdictions },
    { id: 'central', label: t.jurisdictionCentral },
    { id: 'andhra_pradesh', label: t.jurisdictionAp },
    { id: 'telangana', label: t.jurisdictionTelangana },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-8">
      {/* Header Glass Hero */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel-strong relative overflow-hidden rounded-3xl p-6 sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-gradient-to-br from-orange-400/20 to-teal-400/[0.18] blur-3xl"
        />
        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-3xl space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-civic-saffron">
                {t.eyebrowJurisdictions}
              </p>
              <h1 className="font-display text-3xl font-extrabold text-civic-ink sm:text-4xl">
                {t.explorerTitle}
              </h1>
              <p className="text-sm text-civic-slate sm:text-base">{t.explorerSubtitle}</p>
            </div>
            <div className="inline-flex items-baseline gap-2 rounded-2xl border border-civic-border bg-civic-paper/85 px-4 py-2.5 shadow-sm">
              <span className="font-display text-3xl font-extrabold text-civic-saffron">
                <CountUp value={filtered.length} duration={0.5} />
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-civic-slate">
                / {schemes.length}
              </span>
            </div>
          </div>

          {/* Animated Jurisdiction Quick Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {jurisdictionTabs.map((jt) => {
              const active = jurisdiction === jt.id;
              return (
                <button
                  key={jt.id}
                  type="button"
                  onClick={() => setJurisdiction(jt.id)}
                  className={`relative rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                    active
                      ? 'border-transparent text-white dark:text-[#070C18]'
                      : 'border-civic-border bg-civic-paper/75 text-civic-slate hover:text-civic-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="explorerJurisPill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#0F1B33] to-[#0D5A52] shadow-sm dark:from-orange-400 dark:to-teal-300"
                    />
                  )}
                  <span className="relative z-10">{jt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Filter Row */}
          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-civic-slate" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                data-testid="explorer-search"
                className="h-11 w-full rounded-xl border border-civic-border bg-civic-paper/90 pl-10 pr-4 text-sm font-medium text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none"
              />
            </div>

            <select
              value={jurisdiction}
              onChange={(e) => setJurisdiction(e.target.value)}
              data-testid="explorer-jurisdiction"
              aria-label={t.allJurisdictions}
              className="h-11 rounded-xl border border-civic-border bg-civic-paper/90 px-4 text-sm font-semibold text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none md:col-span-3"
            >
              <option value="all">{t.allJurisdictions}</option>
              <option value="central">{t.jurisdictionCentral}</option>
              <option value="andhra_pradesh">{t.jurisdictionAp}</option>
              <option value="telangana">{t.jurisdictionTelangana}</option>
            </select>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label={t.allCategories}
              className="h-11 rounded-xl border border-civic-border bg-civic-paper/90 px-4 text-sm font-semibold text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none md:col-span-2"
            >
              <option value="all">{t.allCategories}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replace('_', ' ').toUpperCase()}
                </option>
              ))}
            </select>

            <select
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
              data-testid="explorer-verification"
              aria-label={t.allVerificationStatuses}
              className="h-11 rounded-xl border border-civic-border bg-civic-paper/90 px-4 text-sm font-semibold text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none md:col-span-2"
            >
              <option value="all">{t.allVerificationStatuses}</option>
              <option value="verified">{t.verifiedRuleBadge}</option>
              <option value="needs_review">{t.needsReviewBadge}</option>
              <option value="unverified">{t.unverifiedBadge}</option>
            </select>
          </div>
        </div>
      </motion.div>

      {/* 3D Tilt Bento Grid */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((scheme, idx) => {
          const catStyle = CATEGORY_STYLE[scheme.category] ?? CATEGORY_STYLE.pension;
          const CatIcon = catStyle.icon;
          const vStatus = scheme.verificationStatus ?? 'unverified';
          return (
            <motion.div
              key={scheme.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(idx * 0.025, 0.25) }}
              className="h-full"
            >
              <TiltCard maxTilt={3.5}>
                <div className="glass-panel group relative flex h-full flex-col justify-between overflow-hidden rounded-3xl p-6 transition-all duration-200 hover:border-civic-saffron/40 hover:shadow-hover">
                  <div
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${catStyle.ribbon}`}
                  />

                  <div className="relative z-10 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          scheme.jurisdiction === 'andhra_pradesh'
                            ? 'bg-orange-500/[0.12] text-civic-saffron'
                            : scheme.jurisdiction === 'telangana'
                              ? 'bg-teal-500/[0.12] text-civic-teal'
                              : 'bg-indigo-500/[0.12] text-civic-indigo'
                        }`}
                      >
                        {scheme.jurisdiction === 'andhra_pradesh'
                          ? t.jurisdictionAp
                          : scheme.jurisdiction === 'telangana'
                            ? t.jurisdictionTelangana
                            : t.jurisdictionCentral}
                      </span>

                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${catStyle.chip}`}>
                        <CatIcon className="h-3 w-3" />
                        {t.categories[scheme.category] ?? scheme.category.replace('_', ' ')}
                      </span>
                    </div>

                    <h2 className="font-display text-lg font-extrabold leading-snug text-civic-ink transition-colors group-hover:text-civic-saffron">
                      {scheme.name[language]}
                    </h2>

                    <div className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500/10 to-amber-400/[0.12] px-3 py-1 text-sm font-bold text-civic-saffron">
                      <Sparkles className="h-3.5 w-3.5" />
                      {scheme.benefitAmount[language]}
                    </div>

                    <p className="line-clamp-3 text-sm leading-relaxed text-civic-slate">
                      {scheme.shortDescription[language]}
                    </p>
                  </div>

                  <div className="relative z-10 mt-5 flex items-center justify-between gap-2 border-t border-civic-border/60 pt-4">
                    <div className="space-y-1">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          vStatus === 'verified'
                            ? 'bg-emerald-500/[0.12] text-civic-emerald'
                            : vStatus === 'needs_review'
                              ? 'bg-amber-500/[0.12] text-amber-700 dark:text-amber-300'
                              : 'bg-slate-500/[0.12] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {vStatus === 'verified'
                          ? t.verifiedRuleBadge
                          : vStatus === 'needs_review'
                            ? t.needsReviewBadge
                            : t.unverifiedBadge}
                      </span>
                      <p className="text-[11px] text-civic-slate">
                        {t.lastChecked}: {scheme.lastChecked}
                      </p>
                    </div>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setSelectedScheme(scheme)}
                      className="rounded-xl bg-civic-sand px-3.5 py-2 text-xs font-bold text-civic-ink transition-all hover:bg-gradient-to-r hover:from-orange-600 hover:to-amber-500 hover:text-white hover:shadow-sm"
                    >
                      {t.viewDetails}
                    </motion.button>
                  </div>
                </div>
              </TiltCard>
            </motion.div>
          );
        })}
      </div>

      {/* Cinematic Frosted Glass Detail Modal */}
      <AnimatePresence>
        {selectedScheme && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
            onClick={() => {
              player.stop();
              setSelectedScheme(null);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={selectedScheme.name[language]}
              initial={{ opacity: 0, scale: 0.93, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 14 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-panel-strong civic-scroll max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-3xl p-6 shadow-2xl sm:p-8"
            >
              <div className="flex items-start justify-between gap-4 border-b border-civic-border pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-civic-saffron">
                    <ShieldCheck className="h-4 w-4" />
                    {selectedScheme.department[language]}
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-extrabold text-civic-ink">
                    {selectedScheme.name[language]}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.93 }}
                    onClick={() => void handleReadModalScheme(selectedScheme)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                      player.isPlaying && player.activeMessageId === `modal-${selectedScheme.id}`
                        ? 'border-rose-500/40 bg-rose-500/[0.12] text-civic-ruby'
                        : 'border-civic-border bg-civic-sand/70 text-civic-ink hover:border-civic-saffron hover:text-civic-saffron'
                    }`}
                  >
                    {player.isPlaying && player.activeMessageId === `modal-${selectedScheme.id}` ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">{t.listenSchemeLabel}</span>
                  </motion.button>
                  <button
                    type="button"
                    aria-label="Close modal"
                    onClick={() => {
                      player.stop();
                      setSelectedScheme(null);
                    }}
                    className="rounded-xl border border-civic-border bg-civic-paper/80 p-2 text-civic-slate hover:bg-civic-sand hover:text-civic-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-5 space-y-5 text-sm">
                <div className="rounded-2xl bg-gradient-to-r from-orange-500/10 via-amber-400/10 to-emerald-500/10 p-5">
                  <p className="text-lg font-extrabold text-civic-saffron">
                    {selectedScheme.benefitAmount[language]}
                  </p>
                  <p className="mt-1 leading-relaxed text-civic-slate">
                    {selectedScheme.benefitSummary[language]}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-civic-border bg-civic-paper/85 p-4">
                    <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-civic-navy">
                      <FileCheck2 className="h-4 w-4 text-civic-saffron" />
                      {t.docsTitle}
                    </div>
                    <ul className="space-y-2 text-sm text-civic-slate">
                      {selectedScheme.requiredDocuments.map((d, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-civic-saffron" />
                          <span>{d.name[language]}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-civic-border bg-civic-paper/85 p-4">
                    <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-civic-navy">
                      <ListChecks className="h-4 w-4 text-civic-emerald" />
                      {t.stepsTitle}
                    </div>
                    <ol className="space-y-2 text-sm text-civic-slate">
                      {selectedScheme.applicationSteps[language].map((s, idx) => (
                        <li key={idx} className="flex gap-2.5">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-civic-sand font-mono text-[11px] font-bold text-civic-ink">
                            {idx + 1}
                          </span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-civic-border bg-civic-sand/50 p-4 text-sm">
                  <div className="flex items-start gap-3">
                    <Building2 className="mt-0.5 h-5 w-5 text-civic-navy" />
                    <div>
                      <p className="font-bold text-civic-ink">{t.officeTitle}</p>
                      <p className="text-civic-slate">{selectedScheme.officeToVisit.name[language]}</p>
                      {selectedScheme.officeToVisit.helpline && (
                        <a
                          href={`tel:${selectedScheme.officeToVisit.helpline}`}
                          className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-civic-saffron hover:underline"
                        >
                          <Phone className="h-3 w-3" />
                          {t.helplineLabel}: {selectedScheme.officeToVisit.helpline}
                        </a>
                      )}
                    </div>
                  </div>
                  <a
                    href={selectedScheme.officialSourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F1B33] to-[#0D5A52] px-4 py-2 text-xs font-bold text-white hover:from-orange-600 hover:to-amber-500 dark:from-orange-500 dark:to-amber-400 dark:text-[#070C18]"
                  >
                    {t.officialSource}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
