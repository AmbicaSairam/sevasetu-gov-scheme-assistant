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
  ShieldAlert,
} from 'lucide-react';
import type { FieldDefinition, SchemeEvaluationResult, SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';

interface SchemeResultCardProps {
  evaluation: SchemeEvaluationResult;
  language: SupportedLanguage;
  fieldMap: Map<string, FieldDefinition>;
  index: number;
}

function handleSpotlightMove(e: MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export function SchemeResultCard({
  evaluation,
  language,
  fieldMap,
  index,
}: SchemeResultCardProps) {
  const t = UI_STRINGS[language];
  const [expanded, setExpanded] = useState(evaluation.status === 'eligible' && index === 0);

  const isEligible = evaluation.status === 'eligible';
  const isNotEligible = evaluation.status === 'not_eligible';
  const isBlocked = evaluation.status === 'blocked_unverified';

  const statusMeta = isEligible
    ? {
        accentBorder: 'border-l-civic-emerald',
        badge: 'bg-emerald-50 text-civic-emerald',
        label: t.tabEligible,
        Icon: CheckCircle2,
      }
    : isNotEligible
      ? {
          accentBorder: 'border-l-civic-ruby',
          badge: 'bg-red-50 text-civic-ruby',
          label: t.tabNotEligible,
          Icon: ShieldAlert,
        }
      : isBlocked
        ? {
            accentBorder: 'border-l-slate-500',
            badge: 'bg-slate-100 text-slate-700',
            label: t.blockedRuleBadge,
            Icon: AlertCircle,
          }
        : {
            accentBorder: 'border-l-amber-500',
            badge: 'bg-amber-50 text-amber-800',
            label: t.tabNeedsInfo,
            Icon: HelpCircle,
          };

  const StatusIcon = statusMeta.Icon;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.04, 0.22) }}
      whileHover={{ y: -2 }}
      onMouseMove={handleSpotlightMove}
      className={`spotlight-surface group rounded-2xl border border-civic-border border-l-4 ${statusMeta.accentBorder} bg-white shadow-card transition-shadow duration-200 hover:border-civic-ink/20 hover:shadow-hover`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="relative z-10 flex w-full items-start justify-between gap-4 p-5 text-left sm:p-6"
      >
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${statusMeta.badge}`}
            >
              <StatusIcon className="h-3.5 w-3.5" />
              {statusMeta.label}
            </span>
            <span
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                evaluation.jurisdiction === 'andhra_pradesh'
                  ? 'bg-orange-50 text-civic-saffron'
                  : evaluation.jurisdiction === 'telangana'
                    ? 'bg-teal-50 text-teal-800'
                    : 'bg-slate-100 text-civic-navy'
              }`}
            >
              {evaluation.jurisdiction === 'andhra_pradesh'
                ? t.jurisdictionAp
                : evaluation.jurisdiction === 'telangana'
                  ? t.jurisdictionTelangana
                  : t.jurisdictionCentral}
            </span>
            <span className="text-xs font-medium uppercase tracking-wide text-civic-slate">
              {t.categories[evaluation.category] ?? evaluation.category.replace('_', ' ')}
            </span>
          </div>

          <h3 className="font-display text-lg font-bold leading-snug text-civic-ink transition-colors group-hover:text-civic-saffron sm:text-xl">
            {evaluation.schemeName[language]}
          </h3>

          <p className="text-sm font-semibold text-civic-saffron sm:text-base">
            {evaluation.benefitAmount[language]}
          </p>

          <p className="text-sm leading-relaxed text-civic-slate">
            {evaluation.benefitSummary[language]}
          </p>
        </div>

        <motion.div
          animate={{ rotate: expanded ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-civic-border bg-civic-cream text-civic-slate transition-colors group-hover:border-civic-saffron/40 group-hover:text-civic-ink"
        >
          <ChevronDown className="h-4 w-4" />
        </motion.div>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24 }}
            className="relative z-10 overflow-hidden border-t border-civic-border/70 bg-civic-cream/45"
          >
            <div className="space-y-5 p-5 sm:p-6">
              {evaluation.status === 'blocked_unverified' && evaluation.blockedReason && (
                <div className="space-y-2 rounded-xl border border-slate-300 bg-slate-100 p-4 text-sm text-civic-ink">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700">
                    <AlertCircle className="h-4 w-4" />
                    {evaluation.verificationStatus === 'needs_review'
                      ? t.needsReviewBadge
                      : t.unverifiedBadge}
                  </div>
                  <p className="text-slate-700">{evaluation.blockedReason[language]}</p>
                </div>
              )}

              {evaluation.failedRules.length > 0 && (
                <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-civic-ruby">
                    <AlertCircle className="h-4 w-4" />
                    {t.rulesFailedTitle}
                  </div>
                  {evaluation.failedRules.map((rule) => (
                    <div key={rule.ruleId} className="space-y-2 text-sm text-civic-ink">
                      <p className="font-semibold">{rule.label[language]}</p>
                      {rule.failReason && (
                        <p className="text-civic-ruby">{rule.failReason[language]}</p>
                      )}
                      {rule.remediation && (
                        <div className="rounded-lg bg-white p-3 text-sm text-civic-slate">
                          <span className="font-semibold text-civic-ink">
                            {t.howToQualify}:{' '}
                          </span>
                          {rule.remediation[language]}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {evaluation.missingFields.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-4">
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-amber-900">
                    {t.missingInfoNeeded}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {evaluation.missingFields.map((fk) => (
                      <span
                        key={fk}
                        className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900"
                      >
                        {fieldMap.get(fk)?.label[language] ?? fk}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {evaluation.passedRules.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-civic-emerald">
                    {t.rulesPassedTitle}
                  </p>
                  <ul className="space-y-1.5">
                    {evaluation.passedRules.map((r) => (
                      <li
                        key={r.ruleId}
                        className="flex items-start gap-2.5 text-sm text-civic-slate"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-civic-emerald" />
                        <span>{r.label[language]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-civic-border bg-white p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-civic-navy">
                    <FileCheck2 className="h-4 w-4 text-civic-saffron" />
                    {t.docsTitle}
                  </div>
                  <ul className="space-y-2 text-sm text-civic-slate">
                    {evaluation.requiredDocuments.map((doc, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-civic-saffron" />
                        <span>{doc.name[language]}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-civic-border bg-white p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-civic-navy">
                    <ListChecks className="h-4 w-4 text-civic-saffron" />
                    {t.stepsTitle}
                  </div>
                  <ol className="space-y-2 text-sm text-civic-slate">
                    {evaluation.applicationSteps[language].map((step, idx) => (
                      <li key={idx} className="flex gap-2.5">
                        <span className="font-bold text-civic-navy">{idx + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-civic-border bg-white p-4 text-sm">
                <div className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-civic-navy" />
                  <div>
                    <p className="font-semibold text-civic-ink">{t.officeTitle}</p>
                    <p className="text-civic-slate">{evaluation.officeToVisit.name[language]}</p>
                    {evaluation.officeToVisit.helpline && (
                      <p className="mt-0.5 text-xs font-semibold text-civic-saffron">
                        {t.helplineLabel}: {evaluation.officeToVisit.helpline}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <motion.a
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    href={evaluation.officialSourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-civic-ink px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-civic-saffron"
                  >
                    {t.officialSource}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </motion.a>
                  <span className="text-xs text-civic-slate">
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
