import { motion } from 'framer-motion';
import { BarChart3, BookOpen, Compass, ShieldCheck } from 'lucide-react';
import type { SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';

export type ActiveTab = 'assistant' | 'explorer' | 'admin';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  language: SupportedLanguage;
  onSelectLanguage: (lang: SupportedLanguage) => void;
  awsMode: 'local' | 'aws';
  storageMode?: 'aws' | 'local-aws-emulators' | 'local-file';
  largeText?: boolean;
  onToggleLargeText?: () => void;
}

const LANGUAGES: Array<{ code: SupportedLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
];

export function Navbar({
  activeTab,
  onSelectTab,
  language,
  onSelectLanguage,
  awsMode,
  storageMode = 'local-file',
  largeText = false,
  onToggleLargeText,
}: NavbarProps) {
  const t = UI_STRINGS[language];

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof Compass }> = [
    { id: 'assistant', label: t.navAssistant, icon: Compass },
    { id: 'explorer', label: t.navExplorer, icon: BookOpen },
    { id: 'admin', label: t.navAdmin, icon: BarChart3 },
  ];

  const modeLabel =
    storageMode === 'aws' || awsMode === 'aws'
      ? 'AWS Cloud'
      : storageMode === 'local-aws-emulators'
        ? 'Local Emulators'
        : 'Verified Rules';

  return (
    <header className="sticky top-0 z-40 border-b border-civic-border/80 bg-civic-cream/85 backdrop-blur-lg">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
        <motion.button
          type="button"
          whileHover={{ x: 2 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => onSelectTab('assistant')}
          className="flex items-center gap-3 py-3 text-left"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-civic-ink text-white shadow-sm ring-1 ring-civic-ink/10">
            <ShieldCheck className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-base font-bold leading-tight tracking-tight text-civic-ink sm:text-lg">
                {t.brandTitle}
              </span>
              <span className="hidden shrink-0 rounded-md bg-civic-sand px-2 py-0.5 text-[11px] font-semibold text-civic-slate sm:inline-flex">
                {modeLabel}
              </span>
            </div>
            <p className="text-xs font-medium text-civic-slate">{t.brandSubtitle}</p>
          </div>
        </motion.button>

        <nav aria-label="Primary navigation" className="flex items-center gap-6 self-stretch">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(tab.id)}
                className={`group relative flex items-center gap-2 py-4 text-sm font-semibold transition-colors duration-150 ${
                  isActive ? 'text-civic-ink' : 'text-civic-slate hover:text-civic-ink'
                }`}
              >
                <Icon
                  className={`h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 ${
                    isActive ? 'text-civic-saffron' : 'text-civic-slate group-hover:text-civic-saffron'
                  }`}
                />
                <span>{tab.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="navUnderline"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-civic-saffron"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 py-2">
          {onToggleLargeText && (
            <button
              type="button"
              aria-pressed={largeText}
              title={t.largeTextLabel}
              data-testid="toggle-large-text"
              onClick={onToggleLargeText}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                largeText
                  ? 'border-civic-saffron bg-orange-50 text-civic-saffron'
                  : 'border-civic-border bg-white/70 text-civic-slate hover:border-civic-ink/30 hover:text-civic-ink'
              }`}
            >
              A+
            </button>
          )}

          <div className="flex items-center gap-1" role="group" aria-label="Language selector">
            {LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <motion.button
                  key={lang.code}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  aria-pressed={active}
                  data-testid={`lang-${lang.code}`}
                  onClick={() => onSelectLanguage(lang.code)}
                  className={`relative rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    active
                      ? 'text-white'
                      : 'text-civic-slate hover:bg-civic-sand/80 hover:text-civic-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeLangBg"
                      transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-civic-ink shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{lang.label}</span>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
