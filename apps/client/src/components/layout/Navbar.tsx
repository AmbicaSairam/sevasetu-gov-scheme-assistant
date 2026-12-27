import { motion } from 'framer-motion';
import { BarChart3, BookOpen, Globe, MessageSquareText, ShieldCheck } from 'lucide-react';
import type { SupportedLanguage } from '@gsa/shared';
import { UI_STRINGS } from '../../i18n/translations.ts';

export type ActiveTab = 'assistant' | 'explorer' | 'admin';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  language: SupportedLanguage;
  onSelectLanguage: (lang: SupportedLanguage) => void;
  awsMode: 'local' | 'aws';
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
}: NavbarProps) {
  const t = UI_STRINGS[language];

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof MessageSquareText }> = [
    { id: 'assistant', label: t.navAssistant, icon: MessageSquareText },
    { id: 'explorer', label: t.navExplorer, icon: BookOpen },
    { id: 'admin', label: t.navAdmin, icon: BarChart3 },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-civic-border bg-civic-cream/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-civic-navy text-white shadow-sm">
            <ShieldCheck className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-serif text-xl font-semibold tracking-tight text-civic-ink">
                {t.brandTitle}
              </span>
              <span className="hidden rounded-full border border-civic-border bg-white px-2 py-0.5 text-[11px] font-medium text-civic-slate sm:inline-flex">
                {awsMode === 'aws' ? 'AWS Cloud' : 'Local AWS Stack'}
              </span>
            </div>
            <p className="text-xs text-civic-slate">{t.brandSubtitle}</p>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-1 rounded-full border border-civic-border bg-civic-sand/70 p-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 sm:text-sm ${
                  isActive ? 'text-white' : 'text-civic-slate hover:text-civic-ink'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="activeNavPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-civic-navy shadow-sm"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 rounded-full border border-civic-border bg-white px-2 py-1 shadow-sm">
          <Globe className="ml-1 h-3.5 w-3.5 text-civic-saffron" />
          {LANGUAGES.map((lang) => {
            const active = language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                data-testid={`lang-${lang.code}`}
                onClick={() => onSelectLanguage(lang.code)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition-all duration-200 ${
                  active
                    ? 'bg-civic-saffron text-white shadow-sm'
                    : 'text-civic-slate hover:bg-civic-sand hover:text-civic-ink'
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
