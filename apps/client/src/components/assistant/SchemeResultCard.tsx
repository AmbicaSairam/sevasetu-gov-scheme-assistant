import { useState } from 'react';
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

  const statusBadge = isEligible
    ? {
        bg: 'bg-emerald-50 text-civic-emerald border-emerald-200',
        label: t.tabEligible,
        Icon: CheckCircle2,
      }
    : isNotEligible
      ? {
          bg: 'bg-red-50 text-civic-ruby border-red-200',
          label: t.tabNotEligible,
          Icon: ShieldAlert,
        }
      : {
          bg: 'bg-amber-50 text-amber-800 border-amber-200',
          label: t.tabNeedsInfo,
          Icon: HelpCircle,
        };

  const StatusIcon = statusBadge.Icon;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.04, 0.24) }}
      whileHover={{ y: -2 }}
      className="group rounded-2xl border border-civic-border bg-white shadow-card transition-all duration-200 hover:border-civic-saffron/40 hover:shadow-hover"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-start justify-between gap-3 p-4 text-left sm:p-5"
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge.bg}`}
            >
              <StatusIcon className="h-3.5 w-3.5" />
              {statusBadge.label}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
            <span className="text-[11px] font-medium uppercase tracking-wider text-civic-slate">
              {evaluation.category.replace('_', ' ')}
            </span>
          </div>

          <h3 className="font-serif text-lg font-semibold leading-snug text-civic-ink transition-colors group-hover:text-civic-navy">
            {evaluation.schemeName[language]}
          </h3>

          <p className="text-sm font-semibold text-civic-saffron">
            {evaluation.benefitAmount[language]}
          </p>

          <p className="text-xs leading-relaxed text-civic-slate">
            {evaluation.benefitSummary[language]}
          </p>
        </div>

        <motion.div
          animate={{ rotate: expanded ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-civic-border bg-civic-cream text-civic-slate group-hover:border-civic-saffron/40 group-hover:text-civic-ink"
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
            className="overflow-hidden border-t border-civic-border/70 bg-civic-cream/40"
          >
            <div className="space-y-4 p-4 sm:p-5">
              {/* Failed Rules & Remediation */}
              {evaluation.failedRules.length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/60 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-civic-ruby">
                    <AlertCircle className="h-4 w-4" />
                    {t.rulesFailedTitle}
                  </div>
                  {evaluation.failedRules.map((rule) => (
                    <div key={rule.ruleId} className="space-y-1.5 text-xs text-civic-ink">
                      <p className="font-semibold">{rule.label[language]}</p>
                      {rule.failReason && (
                        <p className="text-civic-ruby">{rule.failReason[language]}</p>
                      )}
                      {rule.remediation && (
                        <div className="rounded-lg bg-white/90 p-2.5 text-civic-slate">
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

              {/* Missing Info Needed */}
              {evaluation.missingFields.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-900">
                    {t.missingInfoNeeded}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {evaluation.missingFields.map((fk) => (
                      <span
                        key={fk}
                        className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-xs font-medium text-amber-900"
                      >
                        {fieldMap.get(fk)?.label[language] ?? fk}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Passed Rules */}
              {evaluation.passedRules.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-civic-emerald">
                    {t.rulesPassedTitle}
                  </p>
                  <ul className="space-y-1">
                    {evaluation.passedRules.map((r) => (
                      <li
                        key={r.ruleId}
                        className="flex items-start gap-2 text-xs text-civic-slate"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-civic-emerald" />
                        <span>{r.label[language]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Documents, Steps, Office */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-civic-border bg-white p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-civic-navy">
                    <FileCheck2 className="h-4 w-4 text-civic-saffron" />
                    {t.docsTitle}
                  </div>
                  <ul className="space-y-1.5 text-xs text-civic-slate">
                    {evaluation.requiredDocuments.map((doc, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-civic-saffron" />
                        <span>{doc.name[language]}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-civic-border bg-white p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-civic-navy">
                    <ListChecks className="h-4 w-4 text-civic-saffron" />
                    {t.stepsTitle}
                  </div>
                  <ol className="space-y-1.5 text-xs text-civic-slate">
                    {evaluation.applicationSteps[language].map((step, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span className="font-bold text-civic-navy">{idx + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-civic-border bg-white p-3.5 text-xs">
                <div className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-civic-navy" />
                  <div>
                    <p className="font-semibold text-civic-ink">{t.officeTitle}</p>
                    <p className="text-civic-slate">{evaluation.officeToVisit.name[language]}</p>
                    {evaluation.officeToVisit.helpline && (
                      <p className="mt-0.5 font-medium text-civic-saffron">
                        Helpline: {evaluation.officeToVisit.helpline}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <a
                    href={evaluation.officialSourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-civic-navy px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-civic-saffron"
                  >
                    {t.officialSource}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="text-[11px] text-civic-slate">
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
