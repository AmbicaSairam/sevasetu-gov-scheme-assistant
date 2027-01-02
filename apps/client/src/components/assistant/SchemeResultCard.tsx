import { useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  ListChecks,
  Phone,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FieldDefinition, SchemeEvaluationResult, SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';

interface SchemeResultCardProps {
  evaluation: SchemeEvaluationResult;
  language: SupportedLanguage;
  fieldMap: Map<string, FieldDefinition>;
  index: number;
  isSpeaking?: boolean;
  onReadAloud?: () => void;
}

function handleSpotlightMove(e: MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

function MatchRing({ score, status }: { score: number; status: SchemeEvaluationResult['status'] }) {
  const pct = Math.max(0, Math.min(100, Math.round(score * 100)));
  const r = 18;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct / 100);
  const strokeColor =
    status === 'eligible'
      ? '#10B981'
      : status === 'not_eligible'
        ? '#F43F5E'
        : status === 'blocked_unverified'
          ? '#64748B'
          : '#F59E0B';

  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          className="text-civic-border/70"
        />
        <motion.circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="absolute font-mono text-[10px] font-bold text-civic-ink">{pct}%</span>
    </div>
  );
}

export function SchemeResultCard({
  evaluation,
  language,
  fieldMap,
  index,
  isSpeaking = false,
  onReadAloud,
}: SchemeResultCardProps) {
  const t = UI_STRINGS[language];
  const [expanded, setExpanded] = useState(evaluation.status === 'eligible' && index === 0);

  const isEligible = evaluation.status === 'eligible';
  const isNotEligible = evaluation.status === 'not_eligible';
  const isBlocked = evaluation.status === 'blocked_unverified';

  const statusMeta = isEligible
    ? {
        rail: 'from-emerald-500 to-teal-400',
        badge: 'bg-emerald-500/[0.12] text-civic-emerald ring-1 ring-emerald-500/25',
        label: t.tabEligible,
        Icon: CheckCircle2,
      }
    : isNotEligible
      ? {
          rail: 'from-rose-500 to-red-500',
          badge: 'bg-rose-500/[0.12] text-civic-ruby ring-1 ring-rose-500/25',
          label: t.tabNotEligible,
          Icon: ShieldAlert,
        }
      : isBlocked
        ? {
            rail: 'from-slate-500 to-slate-400',
            badge: 'bg-slate-500/[0.12] text-slate-600 dark:text-slate-300 ring-1 ring-slate-500/25',
            label: t.blockedRuleBadge,
            Icon: AlertCircle,
          }
        : {
            rail: 'from-amber-400 to-orange-500',
            badge: 'bg-amber-500/[0.12] text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25',
            label: t.tabNeedsInfo,
            Icon: HelpCircle,
          };

  const StatusIcon = statusMeta.Icon;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 16, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.98 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.22), ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -3 }}
      onMouseMove={handleSpotlightMove}
      className="spotlight-surface glass-panel group relative rounded-3xl transition-all duration-200 hover:border-civic-saffron/35 hover:shadow-hover"
    >
      {/* Glowing left status gradient rail */}
      <div
        aria-hidden="true"
        className={`absolute inset-y-4 left-0 w-1 rounded-r-full bg-gradient-to-b ${statusMeta.rail}`}
      />

      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="relative z-10 flex w-full items-start justify-between gap-4 p-5 pl-6 text-left sm:p-6 sm:pl-7"
      >
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${statusMeta.badge}`}
            >
              <StatusIcon className="h-3.5 w-3.5" />
              {statusMeta.label}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                evaluation.jurisdiction === 'andhra_pradesh'
                  ? 'bg-orange-500/[0.12] text-civic-saffron'
                  : evaluation.jurisdiction === 'telangana'
                    ? 'bg-teal-500/[0.12] text-civic-teal'
                    : 'bg-indigo-500/[0.12] text-civic-indigo'
              }`}
            >
              {evaluation.jurisdiction === 'andhra_pradesh'
                ? t.jurisdictionAp
                : evaluation.jurisdiction === 'telangana'
                  ? t.jurisdictionTelangana
                  : t.jurisdictionCentral}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-civic-slate">
              {t.categories[evaluation.category] ?? evaluation.category.replace('_', ' ')}
            </span>
          </div>

          <h3 className="font-display text-lg font-extrabold leading-snug text-civic-ink transition-colors group-hover:text-civic-saffron sm:text-xl">
            {evaluation.schemeName[language]}
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500/[0.12] via-amber-400/[0.14] to-emerald-500/10 px-3 py-1 text-sm font-bold text-civic-saffron">
              <Sparkles className="h-3.5 w-3.5" />
              {evaluation.benefitAmount[language]}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-civic-slate">
            {evaluation.benefitSummary[language]}
          </p>
        </div>

        <div className="flex flex-col items-center gap-2.5">
          {!isBlocked && <MatchRing score={evaluation.matchScore} status={evaluation.status} />}
          <motion.div
            animate={{ rotate: expanded ? 180 : 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-civic-border bg-civic-sand/70 text-civic-slate transition-colors group-hover:border-civic-saffron/45 group-hover:text-civic-ink"
          >
            <ChevronDown className="h-4 w-4" />
          </motion.div>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 overflow-hidden border-t border-civic-border/65 bg-civic-sand/30"
          >
            <div className="space-y-5 p-5 sm:p-6">
              {onReadAloud && (
                <div className="no-print flex justify-end">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onReadAloud();
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                      isSpeaking
                        ? 'border-rose-500/40 bg-rose-500/10 text-civic-ruby'
                        : 'border-civic-border bg-civic-paper/90 text-civic-ink hover:border-civic-saffron hover:text-civic-saffron'
                    }`}
                  >
                    {isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    <span>{isSpeaking ? t.stopAudio : t.listenSchemeLabel}</span>
                  </motion.button>
                </div>
              )}

              {evaluation.status === 'blocked_unverified' && evaluation.blockedReason && (
                <div className="space-y-2 rounded-2xl border border-slate-400/35 bg-slate-500/10 p-4 text-sm text-civic-ink">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    <AlertCircle className="h-4 w-4" />
                    {evaluation.verificationStatus === 'needs_review'
                      ? t.needsReviewBadge
                      : t.unverifiedBadge}
                  </div>
                  <p className="text-civic-slate">{evaluation.blockedReason[language]}</p>
                </div>
              )}

              {evaluation.failedRules.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/[0.08] p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-civic-ruby">
                    <AlertCircle className="h-4 w-4" />
                    {t.rulesFailedTitle}
                  </div>
                  {evaluation.failedRules.map((rule) => (
                    <div key={rule.ruleId} className="space-y-2 text-sm text-civic-ink">
                      <p className="font-bold">{rule.label[language]}</p>
                      {rule.failReason && (
                        <p className="text-civic-ruby">{rule.failReason[language]}</p>
                      )}
                      {rule.remediation && (
                        <div className="rounded-xl border border-civic-border bg-civic-paper/90 p-3.5 text-sm text-civic-slate">
                          <span className="font-bold text-civic-ink">{t.howToQualify}: </span>
                          {rule.remediation[language]}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {evaluation.missingFields.length > 0 && (
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
                  <p className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {t.missingInfoNeeded}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {evaluation.missingFields.map((fk) => (
                      <span
                        key={fk}
                        className="rounded-lg border border-amber-400/45 bg-civic-paper/90 px-3 py-1 text-xs font-bold text-amber-900 dark:text-amber-200"
                      >
                        {fieldMap.get(fk)?.label[language] ?? fk}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {evaluation.passedRules.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-civic-emerald">
                    {t.rulesPassedTitle}
                  </p>
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {evaluation.passedRules.map((r) => (
                      <li
                        key={r.ruleId}
                        className="flex items-start gap-2 rounded-xl bg-emerald-500/[0.07] px-3 py-2 text-xs font-medium text-civic-ink sm:text-sm"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-civic-emerald" />
                        <span>{r.label[language]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-civic-border bg-civic-paper/90 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-civic-navy">
                    <FileCheck2 className="h-4 w-4 text-civic-saffron" />
                    {t.docsTitle}
                  </div>
                  <ul className="space-y-2 text-sm text-civic-slate">
                    {evaluation.requiredDocuments.map((doc, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-orange-500 to-amber-400" />
                        <span>{doc.name[language]}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-civic-border bg-civic-paper/90 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-civic-navy">
                    <ListChecks className="h-4 w-4 text-civic-emerald" />
                    {t.stepsTitle}
                  </div>
                  <ol className="space-y-2 text-sm text-civic-slate">
                    {evaluation.applicationSteps[language].map((step, idx) => (
                      <li key={idx} className="flex gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-civic-sand font-mono text-[11px] font-bold text-civic-ink">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-civic-border bg-civic-paper/90 p-4 text-sm">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-civic-sand text-civic-navy">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-bold text-civic-ink">{t.officeTitle}</p>
                    <p className="text-civic-slate">{evaluation.officeToVisit.name[language]}</p>
                    {evaluation.officeToVisit.helpline && (
                      <a
                        href={`tel:${evaluation.officeToVisit.helpline}`}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-civic-saffron hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {t.helplineLabel}: {evaluation.officeToVisit.helpline}
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <motion.a
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    href={evaluation.officialSourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F1B33] to-[#0D5A52] px-4 py-2 text-xs font-bold text-white shadow-sm transition-all hover:from-orange-600 hover:to-amber-500 hover:shadow-glow dark:from-orange-500 dark:to-amber-400 dark:text-[#070C18]"
                  >
                    {t.officialSource}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </motion.a>
                  <span className="text-[11px] font-medium text-civic-slate">
                    {t.lastChecked}: {evaluation.lastChecked}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}
