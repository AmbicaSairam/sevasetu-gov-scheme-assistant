import { AnimatePresence, motion } from 'framer-motion';
import { BarChart3, BookOpen, Compass, Moon, Sun } from 'lucide-react';
import type { SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';
import { BrandEmblem } from '../common/BrandEmblem.tsx';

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
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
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
  theme = 'light',
  onToggleTheme,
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
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
      <div className="glass-panel-strong mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2 sm:px-5">
        {/* Brand Mark */}
        <motion.button
          type="button"
          whileHover={{ x: 1.5 }}
          whileTap={{ scale: 0.985 }}
          onClick={() => onSelectTab('assistant')}
          className="flex items-center gap-3 py-1 text-left"
        >
          <BrandEmblem size={42} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-extrabold leading-tight tracking-tight text-civic-ink sm:text-base">
                {t.brandTitle}
              </span>
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-civic-emerald sm:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-civic-emerald" />
                {modeLabel}
              </span>
            </div>
            <p className="hidden truncate text-[11px] font-medium text-civic-slate sm:block">
              {t.brandSubtitle}
            </p>
          </div>
        </motion.button>

        {/* Magnetic Floating Pill Navigation */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-1 rounded-xl border border-civic-border/70 bg-civic-sand/65 p-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(tab.id)}
                className={`group relative flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors duration-150 sm:px-3.5 sm:text-sm ${
                  isActive ? 'text-white dark:text-[#070C18]' : 'text-civic-slate hover:text-civic-ink'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="navPillBg"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#0F1B33] via-[#1B335E] to-[#0D5A52] shadow-sm dark:from-orange-400 dark:via-amber-300 dark:to-teal-300"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 transition-transform duration-200 group-hover:scale-110 ${
                    isActive
                      ? 'text-amber-300 dark:text-[#070C18]'
                      : 'text-civic-slate group-hover:text-civic-saffron'
                  }`}
                />
                <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Utility Controls: Theme + A+ + Language Selector */}
        <div className="flex items-center gap-1.5">
          {onToggleTheme && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.06 }}
              onClick={onToggleTheme}
              aria-label={t.toggleThemeLabel}
              title={t.toggleThemeLabel}
              data-testid="toggle-theme"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-civic-border/80 bg-civic-paper/75 text-civic-ink transition-colors hover:border-civic-saffron/60 hover:text-civic-saffron"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.2 }}
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
                </motion.span>
              </AnimatePresence>
            </motion.button>
          )}

          {onToggleLargeText && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              aria-pressed={largeText}
              title={t.largeTextLabel}
              data-testid="toggle-large-text"
              onClick={onToggleLargeText}
              className={`flex h-8 items-center justify-center rounded-lg border px-2.5 text-xs font-extrabold transition-all ${
                largeText
                  ? 'border-civic-saffron bg-civic-saffron/15 text-civic-saffron shadow-sm'
                  : 'border-civic-border/80 bg-civic-paper/75 text-civic-slate hover:border-civic-ink/30 hover:text-civic-ink'
              }`}
            >
              A+
            </motion.button>
          )}

          <div
            className="flex items-center gap-0.5 rounded-xl border border-civic-border/80 bg-civic-sand/70 p-0.5"
            role="group"
            aria-label="Language selector"
          >
            {LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <motion.button
                  key={lang.code}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  aria-pressed={active}
                  data-testid={`lang-${lang.code}`}
                  onClick={() => onSelectLanguage(lang.code)}
                  className={`relative rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors duration-150 ${
                    active ? 'text-white' : 'text-civic-slate hover:text-civic-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeLangBg"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-orange-600 to-amber-500 shadow-sm dark:from-orange-500 dark:to-amber-400"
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
