import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  ExternalLink,
  FileCheck2,
  ListChecks,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { SchemeDefinition, SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';

interface SchemeExplorerProps {
  schemes: SchemeDefinition[];
  language: SupportedLanguage;
}

function handleCardSpotlight(e: MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export function SchemeExplorer({ schemes, language }: SchemeExplorerProps) {
  const t = UI_STRINGS[language];
  const [search, setSearch] = useState('');
  const [jurisdiction, setJurisdiction] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [verificationFilter, setVerificationFilter] = useState<string>('all');
  const [selectedScheme, setSelectedScheme] = useState<SchemeDefinition | null>(null);

  useEffect(() => {
    if (!selectedScheme) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedScheme(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedScheme]);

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

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8">
      <div className="space-y-5 border-b border-civic-border pb-6">
        <div className="max-w-3xl space-y-1.5">
          <h1 className="font-display text-3xl font-bold text-civic-ink sm:text-4xl">
            {t.explorerTitle}
          </h1>
          <p className="text-base text-civic-slate">{t.explorerSubtitle}</p>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-civic-slate" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              data-testid="explorer-search"
              className="h-11 w-full rounded-xl border border-civic-border bg-white pl-10 pr-4 text-sm text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none"
            />
          </div>

          <select
            value={jurisdiction}
            onChange={(e) => setJurisdiction(e.target.value)}
            data-testid="explorer-jurisdiction"
            className="h-11 rounded-xl border border-civic-border bg-white px-4 text-sm font-medium text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none md:col-span-3"
          >
            <option value="all">{t.allJurisdictions}</option>
            <option value="central">{t.jurisdictionCentral}</option>
            <option value="andhra_pradesh">{t.jurisdictionAp}</option>
            <option value="telangana">{t.jurisdictionTelangana}</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-11 rounded-xl border border-civic-border bg-white px-4 text-sm font-medium text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none md:col-span-3"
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
            className="h-11 rounded-xl border border-civic-border bg-white px-4 text-sm font-medium text-civic-ink shadow-sm focus:border-civic-saffron focus:outline-none md:col-span-2"
          >
            <option value="all">{t.allVerificationStatuses}</option>
            <option value="verified">{t.verifiedRuleBadge}</option>
            <option value="needs_review">{t.needsReviewBadge}</option>
            <option value="unverified">{t.unverifiedBadge}</option>
          </select>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((scheme, idx) => (
          <motion.div
            key={scheme.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.2) }}
            whileHover={{ y: -3 }}
            onMouseMove={handleCardSpotlight}
            className="spotlight-surface group flex flex-col justify-between rounded-2xl border border-civic-border bg-white p-6 shadow-card transition-all duration-200 hover:border-civic-ink/25 hover:shadow-hover"
          >
            <div className="relative z-10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    scheme.jurisdiction === 'andhra_pradesh'
                      ? 'bg-orange-50 text-civic-saffron'
                      : scheme.jurisdiction === 'telangana'
                        ? 'bg-teal-50 text-teal-800'
                        : 'bg-slate-100 text-civic-navy'
                  }`}
                >
                  {scheme.jurisdiction === 'andhra_pradesh'
                    ? t.jurisdictionAp
                    : scheme.jurisdiction === 'telangana'
                      ? t.jurisdictionTelangana
                      : t.jurisdictionCentral}
                </span>
                <span className="text-xs font-medium uppercase tracking-wider text-civic-slate">
                  {t.categories[scheme.category] ?? scheme.category.replace('_', ' ')}
                </span>
              </div>

              <h2 className="font-display text-lg font-bold leading-snug text-civic-ink transition-colors group-hover:text-civic-saffron">
                {scheme.name[language]}
              </h2>

              <p className="text-sm font-semibold text-civic-saffron">
                {scheme.benefitAmount[language]}
              </p>

              <p className="line-clamp-3 text-sm leading-relaxed text-civic-slate">
                {scheme.shortDescription[language]}
              </p>
            </div>

            <div className="relative z-10 mt-5 flex items-center justify-between gap-2 border-t border-civic-border/70 pt-4">
              <div className="space-y-1">
                <span
                  className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${
                    (scheme.verificationStatus ?? 'unverified') === 'verified'
                      ? 'bg-emerald-50 text-civic-emerald'
                      : scheme.verificationStatus === 'needs_review'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {(scheme.verificationStatus ?? 'unverified') === 'verified'
                    ? t.verifiedRuleBadge
                    : scheme.verificationStatus === 'needs_review'
                      ? t.needsReviewBadge
                      : t.unverifiedBadge}
                </span>
                <p className="text-xs text-civic-slate">
                  {t.lastChecked}: {scheme.lastChecked}
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setSelectedScheme(scheme)}
                className="rounded-lg bg-civic-sand px-3.5 py-1.5 text-xs font-semibold text-civic-ink transition-colors hover:bg-civic-ink hover:text-white"
              >
                {t.viewDetails}
              </motion.button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Scheme Detail Modal */}
      <AnimatePresence>
        {selectedScheme && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-civic-ink/50 p-4 backdrop-blur-sm"
            onClick={() => setSelectedScheme(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={selectedScheme.name[language]}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="civic-scroll max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-civic-border bg-white p-6 shadow-2xl sm:p-8"
            >
              <div className="flex items-start justify-between gap-4 border-b border-civic-border pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-civic-saffron">
                    <ShieldCheck className="h-4 w-4" />
                    {selectedScheme.department[language]}
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-bold text-civic-ink">
                    {selectedScheme.name[language]}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setSelectedScheme(null)}
                  className="rounded-lg border border-civic-border p-2 text-civic-slate hover:bg-civic-sand hover:text-civic-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-5 text-sm">
                <div className="rounded-xl bg-civic-cream p-4">
                  <p className="text-base font-semibold text-civic-saffron">
                    {selectedScheme.benefitAmount[language]}
                  </p>
                  <p className="mt-1 leading-relaxed text-civic-slate">
                    {selectedScheme.benefitSummary[language]}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-civic-border p-4">
                    <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-civic-navy">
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

                  <div className="rounded-xl border border-civic-border p-4">
                    <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-civic-navy">
                      <ListChecks className="h-4 w-4 text-civic-saffron" />
                      {t.stepsTitle}
                    </div>
                    <ol className="space-y-2 text-sm text-civic-slate">
                      {selectedScheme.applicationSteps[language].map((s, idx) => (
                        <li key={idx} className="flex gap-2.5">
                          <span className="font-bold text-civic-navy">{idx + 1}.</span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-civic-border bg-civic-cream/50 p-4 text-sm">
                  <div className="flex items-start gap-3">
                    <Building2 className="mt-0.5 h-5 w-5 text-civic-navy" />
                    <div>
                      <p className="font-semibold text-civic-ink">{t.officeTitle}</p>
                      <p className="text-civic-slate">{selectedScheme.officeToVisit.name[language]}</p>
                      {selectedScheme.officeToVisit.helpline && (
                        <p className="mt-0.5 text-xs font-semibold text-civic-saffron">
                          {t.helplineLabel}: {selectedScheme.officeToVisit.helpline}
                        </p>
                      )}
                    </div>
                  </div>
                  <a
                    href={selectedScheme.officialSourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-civic-ink px-4 py-2 text-xs font-semibold text-white hover:bg-civic-saffron"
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
