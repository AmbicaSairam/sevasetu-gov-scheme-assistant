import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ShieldCheck, Sparkles } from 'lucide-react';
import type { FieldDefinition, SchemeDefinition, SupportedLanguage } from '@gsa/shared';
import { AdminDashboard } from './components/admin/AdminDashboard.tsx';
import { AssistantWorkspace } from './components/assistant/AssistantWorkspace.tsx';
import { SchemeExplorer } from './components/explorer/SchemeExplorer.tsx';
import { AuroraBackground } from './components/layout/AuroraBackground.tsx';
import { Navbar, type ActiveTab } from './components/layout/Navbar.tsx';
import { fetchFieldSchema, fetchHealth, fetchSchemes } from './services/api.ts';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('assistant');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [awsMode, setAwsMode] = useState<'local' | 'aws'>('local');
  const [storageMode, setStorageMode] = useState<'aws' | 'local-aws-emulators' | 'local-file'>('local-file');
  const [serverAsrAvailable, setServerAsrAvailable] = useState<boolean>(true);
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  const [schemes, setSchemes] = useState<SchemeDefinition[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return window.localStorage.getItem('gsa-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('gsa-large-text') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
    try {
      window.localStorage.setItem('gsa-large-text', String(largeText));
    } catch {
      // Ignore storage restrictions
    }
  }, [largeText]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('gsa-theme', theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  const loadBootstrapData = useCallback(async () => {
    try {
      const [health, schemaFields, schemeList] = await Promise.all([
        fetchHealth(),
        fetchFieldSchema(),
        fetchSchemes(),
      ]);
      setAwsMode(health.awsMode);
      if (health.storageMode) setStorageMode(health.storageMode);
      setServerAsrAvailable(
        typeof health.services?.serverAsrAvailable === 'boolean'
          ? health.services.serverAsrAvailable
          : true
      );
      setFields(schemaFields);
      setSchemes(schemeList);
    } catch {
      // Handled smoothly on individual user actions if API is warming up
    }
  }, []);

  useEffect(() => {
    void loadBootstrapData();
  }, [loadBootstrapData]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col">
        <AuroraBackground />

        <div className="relative z-10 flex min-h-screen flex-col">
          <Navbar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            language={language}
            onSelectLanguage={setLanguage}
            awsMode={awsMode}
            storageMode={storageMode}
            largeText={largeText}
            onToggleLargeText={() => setLargeText((v) => !v)}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          />

          <main className="flex-1">
            <AnimatePresence mode="wait">
              {activeTab === 'assistant' && (
                <motion.div
                  key="assistant"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <AssistantWorkspace
                    language={language}
                    onLanguageDetected={setLanguage}
                    fieldDefinitions={fields}
                    schemesCount={schemes.length}
                    serverAsrAvailable={serverAsrAvailable}
                  />
                </motion.div>
              )}

              {activeTab === 'explorer' && (
                <motion.div
                  key="explorer"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <SchemeExplorer schemes={schemes} language={language} />
                </motion.div>
              )}

              {activeTab === 'admin' && (
                <motion.div
                  key="admin"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <AdminDashboard
                    language={language}
                    schemes={schemes}
                    theme={theme}
                    onSchemeAdded={loadBootstrapData}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          <footer className="no-print mt-12 border-t border-civic-border/60 bg-civic-paper/45 backdrop-blur-md">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-civic-slate sm:px-8">
              <div className="flex items-center gap-2 font-medium">
                <ShieldCheck className="h-4 w-4 text-civic-emerald" />
                <span>
                  Government Scheme Eligibility Assistant — Deterministic Official Rule Verification (EN / TE / HI)
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-civic-border/80 bg-civic-paper/70 px-3 py-1 font-semibold text-civic-ink">
                <Sparkles className="h-3.5 w-3.5 text-civic-saffron" />
                <span>Batch-16 · Dept. of CSE, ACET(A)</span>
              </div>
            </div>
          </footer>
        </div>
      </div>
    </MotionConfig>
  );
}

export default App;
